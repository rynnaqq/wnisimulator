import { describe, expect, it, vi } from 'vitest';
import type { CloudCommand, CloudRoom, CommitInput } from '../../packages/cloud/src/types.ts';
import type { ServerResponse } from '../../packages/protocol/src/index.ts';
import {
  MAX_COMMAND_BYTES,
  createCorsGateway,
  handleAuthenticatedGameRequest,
  parseAllowedOrigins,
} from '../../supabase/functions/game/http.ts';
import { SupabaseRpcStore, type RpcClient, type RpcResult } from '../../supabase/functions/game/rpc-store.ts';

const ACTOR = '00000000-0000-4000-8000-000000000001';

function request(body: BodyInit = '{}', headers: HeadersInit = {}): Request {
  return new Request('https://project.supabase.co/functions/v1/game', {
    method: 'POST',
    body,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function service(response: ServerResponse = { ok: true }) {
  return { execute: vi.fn(async (_actor: string, _command: CloudCommand) => response) };
}

class RecordingRpc implements RpcClient {
  calls: Array<{ name: string; args?: Record<string, unknown> }> = [];
  results = new Map<string, RpcResult>();

  rpc(name: string, args?: Record<string, unknown>): Promise<RpcResult> {
    this.calls.push({ name, args });
    return Promise.resolve(this.results.get(name) ?? { data: null, error: null });
  }
}

describe('Supabase Edge HTTP adapter', () => {
  it('allows the custom production domain on preflight and failures while rejecting lookalikes', async () => {
    const gateway = createCorsGateway(async () => Response.json({ ok: false, code: 'INVALID_SESSION' }, { status: 401 }));
    const origin = 'https://aurvy.ai.id';
    const preflight = await gateway(new Request('https://edge.example/game', { method: 'OPTIONS', headers: { Origin: origin } }));
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    const failure = await gateway(request('{}', { Origin: origin }));
    expect(failure.status).toBe(401);
    expect(failure.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    for (const bad of ['https://aurvy.ai.id.evil.example', 'http://aurvy.ai.id', 'https://evilaurvy.ai.id']) {
      const blocked = await gateway(new Request('https://edge.example/game', { method: 'OPTIONS', headers: { Origin: bad } }));
      expect(blocked.status).toBe(403);
      expect(blocked.headers.has('Access-Control-Allow-Origin')).toBe(false);
    }
  });
  it('derives the actor only from verified context and forwards the command', async () => {
    const fake = service({ ok: false, code: 'VALIDATION', error: 'contoh' });
    const command = { event: 'room:resume', requestId: 'resume-001', code: 'ABC234' };

    const response = await handleAuthenticatedGameRequest(request(JSON.stringify(command)), {
      actor: ACTOR,
      service: fake,
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: false, code: 'VALIDATION', error: 'contoh' });
    expect(fake.execute).toHaveBeenCalledWith(ACTOR, command);
  });

  it('rejects a missing verified actor before executing the service', async () => {
    const fake = service();
    const response = await handleAuthenticatedGameRequest(request(), { actor: null, service: fake });

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ ok: false, code: 'INVALID_SESSION' });
    expect(fake.execute).not.toHaveBeenCalled();
  });

  it('uses the verified account name for create and join instead of client nickname values', async () => {
    const fake = service();
    for (const event of ['room:create', 'room:join']) {
      const response = await handleAuthenticatedGameRequest(request(JSON.stringify({ event, requestId: 'name-0001', payload: { character: 1, name: 'Someone_else' } })), { actor: ACTOR, playerName: 'BuDi_62', service: fake });
      expect(response.status).toBe(200);
      expect(fake.execute).toHaveBeenLastCalledWith(ACTOR, { event, requestId: 'name-0001', payload: { character: 1, name: 'BuDi_62' } });
    }
    // A just-updated display name may arrive before the JWT refresh. Only a
    // casing variant of the same verified account is accepted from the client.
    await handleAuthenticatedGameRequest(request(JSON.stringify({ event: 'room:create', requestId: 'name-0002', payload: { character: 0, name: 'BUDI_62' } })), { actor: ACTOR, playerName: 'budi_62', service: fake });
    expect(fake.execute).toHaveBeenLastCalledWith(ACTOR, { event: 'room:create', requestId: 'name-0002', payload: { character: 0, name: 'BUDI_62' } });
  });

  it('rejects invalid JSON and counts the actual UTF-8 body bytes', async () => {
    const fake = service();
    const invalid = await handleAuthenticatedGameRequest(request('{'), { actor: ACTOR, service: fake });
    const multibyte = JSON.stringify({ value: 'é'.repeat(MAX_COMMAND_BYTES / 2) });
    expect(multibyte.length).toBeLessThan(MAX_COMMAND_BYTES);
    const oversized = await handleAuthenticatedGameRequest(request(multibyte), { actor: ACTOR, service: fake });

    expect(invalid.status).toBe(400);
    expect(oversized.status).toBe(413);
    expect(fake.execute).not.toHaveBeenCalled();
  });

  it('hides service and RPC failures behind a retryable response', async () => {
    const fake = { execute: vi.fn(async () => { throw new Error('private snapshot leaked here'); }) };
    const response = await handleAuthenticatedGameRequest(request(), { actor: ACTOR, service: fake });
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).toContain('RETRYABLE');
    expect(body).not.toContain('private snapshot');
  });

  it('handles preflight, method checks, allowed origins, and CLI requests without Origin', async () => {
    const secured = vi.fn(async () => Response.json({ ok: true }));
    const gateway = createCorsGateway(secured, parseAllowedOrigins('https://game.example, https://other.example/'));
    const preflight = await gateway(new Request('https://edge.example/game', {
      method: 'OPTIONS',
      headers: { Origin: 'https://game.example' },
    }));
    const forbidden = await gateway(new Request('https://edge.example/game', {
      method: 'POST',
      headers: { Origin: 'https://evil.example' },
    }));
    const get = await gateway(new Request('https://edge.example/game', {
      method: 'GET',
      headers: { Origin: 'https://game.example' },
    }));
    const cli = await gateway(request());

    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('https://game.example');
    expect(preflight.headers.get('Access-Control-Allow-Headers')).toContain('authorization');
    expect(forbidden.status).toBe(403);
    expect(get.status).toBe(405);
    expect(get.headers.get('Allow')).toBe('POST, OPTIONS');
    expect(cli.status).toBe(200);
    expect(secured).toHaveBeenCalledTimes(1);
  });

  it('adds CORS to authenticated failures without mutating the original response', async () => {
    const original = Response.json({ error: 'unauthorized' }, { status: 401 });
    const gateway = createCorsGateway(async () => original, new Set(['https://game.example']));
    const response = await gateway(request('{}', { Origin: 'https://game.example' }));

    expect(response.status).toBe(401);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://game.example');
    expect(response.headers.get('Vary')).toContain('Origin');
    expect(original.headers.has('Access-Control-Allow-Origin')).toBe(false);
  });
});

describe('Supabase game RPC store', () => {
  it('maps all five service-role RPCs to the frozen argument contract', async () => {
    const rpc = new RecordingRpc();
    const room = {
      code: 'ABC234', hostId: ACTOR, status: 'lobby', players: [], game: null,
      revision: 1, createdAt: 1, updatedAt: 1,
    } satisfies CloudRoom;
    const input = {
      actor: ACTOR,
      requestId: 'request-001',
      fingerprint: 'fingerprint',
      expectedRevision: 0,
      record: room,
      views: [],
      response: { ok: true },
    } satisfies CommitInput;
    rpc.results.set('wni_find_room', { data: 'ABC234', error: null });
    rpc.results.set('wni_load_room', { data: room, error: null });
    rpc.results.set('wni_read_request', { data: { fingerprint: 'fingerprint', response: { ok: true } }, error: null });
    rpc.results.set('wni_commit_room', { data: { status: 'committed' }, error: null });
    rpc.results.set('wni_rate_limit', { data: true, error: null });
    const store = new SupabaseRpcStore(rpc);

    await store.findRoom(ACTOR);
    await store.loadRoom('ABC234');
    await store.readRequest(ACTOR, 'request-001');
    await store.commit(input);
    await store.rateLimit(ACTOR);

    expect(rpc.calls).toEqual([
      { name: 'wni_find_room', args: { p_user_id: ACTOR } },
      { name: 'wni_load_room', args: { p_code: 'ABC234' } },
      { name: 'wni_read_request', args: { p_user_id: ACTOR, p_request_id: 'request-001' } },
      {
        name: 'wni_commit_room',
        args: {
          p_actor: ACTOR,
          p_request_id: 'request-001',
          p_fingerprint: 'fingerprint',
          p_expected_revision: 0,
          p_record: room,
          p_views: [],
          p_response: { ok: true },
        },
      },
      { name: 'wni_rate_limit', args: { p_user_id: ACTOR } },
    ]);
  });

  it('rejects RPC errors and malformed commit results', async () => {
    const failed = new RecordingRpc();
    failed.results.set('wni_find_room', { data: null, error: { code: '42501', message: 'secret detail' } });
    await expect(new SupabaseRpcStore(failed).findRoom(ACTOR)).rejects.not.toThrow('secret detail');

    const malformed = new RecordingRpc();
    malformed.results.set('wni_commit_room', { data: { status: 'surprise' }, error: null });
    const store = new SupabaseRpcStore(malformed);
    await expect(store.commit({
      actor: ACTOR,
      requestId: 'request-001',
      fingerprint: 'fingerprint',
      expectedRevision: 0,
      record: {
        code: 'ABC234', hostId: ACTOR, status: 'lobby', players: [], game: null,
        revision: 1, createdAt: 1, updatedAt: 1,
      },
      views: [],
      response: { ok: true },
    })).rejects.toThrow('status tidak dikenal');
  });
});
