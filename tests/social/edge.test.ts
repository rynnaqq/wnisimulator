import { describe, expect, it, vi } from 'vitest';
import { createSocialService } from '../../packages/social/src/index.ts';
import { handleSocialRequest, MAX_SOCIAL_BYTES } from '../../supabase/functions/social/http.ts';

const ACTOR = '10000000-0000-4000-8000-000000000001';
const SESSION = 'a0000000-0000-4000-8000-000000000001';
const EMPTY_STATE = { friends: [], incoming: [], outgoing: [], invites: [], messages: [] };

describe('social Edge boundary', () => {
  it('requires user and session claims before calling the service', async () => {
    const execute = vi.fn();
    const response = await handleSocialRequest(new Request('https://example.test', {
      method: 'POST', body: JSON.stringify({ requestId: 'state-1', event: 'state' }),
    }), { service: { execute } });
    expect(response.status).toBe(401);
    expect(execute).not.toHaveBeenCalled();
  });

  it('bounds and parses JSON, maps rate limits, and disables caching', async () => {
    const execute = vi.fn().mockResolvedValue({ ok: false, code: 'RATE_LIMITED', error: 'Tunggu.' });
    const response = await handleSocialRequest(new Request('https://example.test', {
      method: 'POST', body: JSON.stringify({ requestId: 'chat-1', event: 'chat_send', payload: { roomCode: 'ABC123', body: 'halo' } }),
    }), { actor: ACTOR, sessionId: SESSION, service: { execute } });
    expect(response.status).toBe(429);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(execute).toHaveBeenCalledTimes(1);

    const invalid = await handleSocialRequest(new Request('https://example.test', { method: 'POST', body: '{' }), {
      actor: ACTOR, sessionId: SESSION, service: { execute },
    });
    expect(invalid.status).toBe(400);
    const oversized = await handleSocialRequest(new Request('https://example.test', {
      method: 'POST', headers: { 'Content-Length': String(MAX_SOCIAL_BYTES + 1) }, body: '{}',
    }), { actor: ACTOR, sessionId: SESSION, service: { execute } });
    expect(oversized.status).toBe(413);
  });

  it('normalizes a safe command and sends only trusted actor/session arguments to the RPC', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { ok: true, state: EMPTY_STATE }, error: null });
    const service = createSocialService({ rpc });
    await expect(service.execute(ACTOR, SESSION, {
      requestId: 'friend-1', event: 'friend_request', payload: { username: ' BiMa ', roomCode: 'abc123' },
    })).resolves.toEqual({ ok: true, state: EMPTY_STATE });
    expect(rpc).toHaveBeenCalledWith('wni_social_execute', {
      p_actor: ACTOR, p_session_id: SESSION, p_request_id: 'friend-1', p_event: 'friend_request',
      p_payload: { username: 'bima', roomCode: 'ABC123' },
    });
    await expect(service.execute(ACTOR, SESSION, {
      requestId: 'bad-extra', event: 'chat_send', payload: { roomCode: 'ABC123', body: 'halo', senderId: ACTOR },
    })).resolves.toMatchObject({ ok: false, code: 'VALIDATION' });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
