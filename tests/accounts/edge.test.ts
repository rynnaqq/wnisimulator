import { describe, expect, it, vi } from 'vitest';
import { handleAccountRequest, MAX_ACCOUNT_BYTES, accountClientAddress } from '../../supabase/functions/accounts/http.ts';
import { SupabaseAccountStore, activeManagedSession } from '../../supabase/functions/accounts/rpc-store.ts';
import { SupabaseAccountAdmin } from '../../supabase/functions/accounts/admin.ts';
import { handleVerifiedGameRequest } from '../../supabase/functions/game/session.ts';
import type { RpcClient } from '../../supabase/functions/game/rpc-store.ts';
import type { AccountResponse } from '../../packages/accounts/src/types.ts';

const ACTOR = '00000000-0000-4000-8000-000000000111';
const SESSION = '00000000-0000-4000-8000-000000000222';
const command = { action: 'register', username: 'warga_62', password: 'Password-test-42!' };
const request = (body: string, headers: HeadersInit = {}) => new Request('https://edge.example/accounts', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body });

describe('account HTTP and privileged adapters', () => {
  it('bounds input before privileged work and contains unexpected failures', async () => {
    const execute = vi.fn(async (): Promise<AccountResponse> => ({ ok: true }));
    const service = { execute };
    expect((await handleAccountRequest(request('{'), service)).status).toBe(400);
    expect((await handleAccountRequest(request('a'.repeat(MAX_ACCOUNT_BYTES + 1)), service)).status).toBe(413);
    expect(execute).not.toHaveBeenCalled();
    const success = await handleAccountRequest(request(JSON.stringify(command), { 'x-forwarded-for': '192.0.2.4, 10.0.0.1' }), service);
    expect(success.status).toBe(200);
    expect(execute).toHaveBeenCalledWith(command, '10.0.0.1');
    const failed = await handleAccountRequest(request('{}'), { execute: async () => { throw new Error('private password'); } });
    expect(failed.status).toBe(500);
    expect(await failed.text()).not.toContain('private');
  });

  it('maps retry throttles and generic failures to controlled HTTP responses', async () => {
    const rate = await handleAccountRequest(request('{}'), { execute: async () => ({ ok: false, code: 'RATE_LIMITED', error: 'Waktu jeda.', retryAfterSeconds: 900 }) });
    expect(rate.status).toBe(429);
    expect(rate.headers.get('Retry-After')).toBe('900');
    const duplicate = await handleAccountRequest(request('{}'), { execute: async () => ({ ok: false, code: 'USERNAME_TAKEN', error: 'Username sudah dipakai.' }) });
    expect(duplicate.status).toBe(409);
  });

  it('keeps managed credentials server-side and confirms signup without sending email', async () => {
    const adminApi = {
      createUser: vi.fn(async (_input: unknown) => ({ data: { user: { id: ACTOR } }, error: null })),
      deleteUser: vi.fn(async (_id: string) => ({ data: {}, error: null })),
    };
    const passwordClient = { auth: {
      signInWithPassword: vi.fn(async (_input: unknown) => ({ data: { user: { id: ACTOR, email: 'warga_62@accounts.wni.invalid' }, session: {} }, error: null })),
      signOut: vi.fn(async (_input: unknown) => ({ error: null })),
    } };
    const admin = new SupabaseAccountAdmin({ auth: { admin: adminApi } }, passwordClient);
    expect(await admin.createUser('warga_62@accounts.wni.invalid', command.password, 'WaRgA_62')).toEqual({ id: ACTOR });
    expect(adminApi.createUser).toHaveBeenCalledWith({ email: 'warga_62@accounts.wni.invalid', password: command.password, email_confirm: true, user_metadata: { username: 'warga_62', display_username: 'WaRgA_62' } });
    await admin.deleteUser(ACTOR);
    expect(adminApi.deleteUser).toHaveBeenCalledWith(ACTOR);
    expect(await admin.verifyPassword('warga_62@accounts.wni.invalid', command.password)).toEqual({ id: ACTOR });
    expect(passwordClient.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('ignores a spoofed first forwarded address and treats IP headers only as supplemental limits', () => {
    expect(accountClientAddress(request('{}', { 'x-forwarded-for': '198.51.100.8, 192.0.2.4' }))).toBe('192.0.2.4');
    expect(accountClientAddress(request('{}', { 'x-forwarded-for': '198.51.100.8, 192.0.2.4', 'cf-connecting-ip': '203.0.113.4' }))).toBe('203.0.113.4');
    expect(accountClientAddress(request('{}', { 'x-forwarded-for': 'malformed, 999.999.1.1' }))).toBe('unknown');
    expect(accountClientAddress(request('{}', { 'cf-connecting-ip': '2001:db8::1' }))).toBe('2001:db8::1');
  });

  it('validates service-only RPC results and fails closed on backend errors', async () => {
    const results: Record<string, unknown> = {
      wni_accounts_get_profile: { username: 'warga_62', userId: ACTOR },
      wni_accounts_save_profile: true,
      wni_accounts_rate_limit: { allowed: true, retryAfterSeconds: 0 }, wni_accounts_session_active: true,
    };
    const rpc = vi.fn(async (name: string, _args?: Record<string, unknown>) => ({ data: results[name], error: null }));
    const client: RpcClient = { rpc };
    const store = new SupabaseAccountStore(client);
    const profile = (await store.getProfile('warga_62'))!;
    expect(profile).toEqual({ username: 'warga_62', userId: ACTOR });
    expect(await store.saveProfile(profile)).toBe(true);
    expect(await store.rateLimit('register:user:warga_62', 3, 900)).toEqual({ allowed: true, retryAfterSeconds: 0 });
    expect(await activeManagedSession(client, ACTOR, SESSION)).toBe(true);
    expect(rpc).toHaveBeenCalledWith('wni_accounts_session_active', { p_user_id: ACTOR, p_session_id: SESSION });
    expect(await activeManagedSession(client, ACTOR, 'spoofed')).toBe(false);
    results.wni_accounts_get_profile = { username: 'warga_62', userId: 'not-a-uuid' };
    await expect(store.getProfile('warga_62')).rejects.toThrow();
    const failed = new SupabaseAccountStore({ rpc: async () => ({ data: null, error: { message: 'private database info' } }) });
    await expect(failed.getProfile('warga_62')).rejects.toThrow('Account database operation failed');
  });

  it('rejects revoked or unprovisioned game sessions before executing any command', async () => {
    const service = { execute: vi.fn(async () => ({ ok: true as const })) };
    const rpc = vi.fn(async () => ({ data: false, error: null }));
    const context = { actor: ACTOR, sessionId: SESSION, playerName: 'Warga_62', client: { rpc }, service };
    expect((await handleVerifiedGameRequest(request('{}'), context)).status).toBe(401);
    expect(service.execute).not.toHaveBeenCalled();
    rpc.mockResolvedValueOnce({ data: true, error: null });
    expect((await handleVerifiedGameRequest(request('{}'), context)).status).toBe(200);
    expect(service.execute).toHaveBeenCalledTimes(1);
    const broken = await handleVerifiedGameRequest(request('{}'), { ...context, client: { rpc: async () => ({ data: null, error: { message: 'internal SQL' } }) } });
    expect(broken.status).toBe(500);
    expect(await broken.text()).not.toContain('internal SQL');
  });
});
