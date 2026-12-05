import type { BrowserContext } from '@playwright/test';
import type { CloudCommand } from '../../packages/cloud/src/types';
import type { ServerResponse } from '../../packages/protocol/src/index';
import type { AdminResponse } from '../../packages/admin/src/types';
import type { SocialCommand, SocialResponse } from '../../packages/social/src/types';

export const TEST_URL = 'https://wni-tests.supabase.co';
export const ids = ['10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000003'];
export const usernames = ['ayu_62', 'bima_62', 'citra_62'];
export const displayUsernames = ['Ayu_62', 'Bima_62', 'Citra_62'];
export const emails = usernames.map(username => `${username}@accounts.wni.invalid`);
export const calls: Array<{ path: string; body: Record<string, any>; url: string }> = [];

interface MockAccount {
  id: string;
  username: string;
  displayUsername?: string;
  password: string;
}

const accounts = new Map<string, MockAccount>();
let rejectUserUpdate = false;

export function resetMockAccounts() {
  accounts.clear();
  usernames.forEach((username, index) => accounts.set(username, {
    id: ids[index], username, displayUsername: displayUsernames[index], password: 'warga-bersama-2026',
  }));
  rejectUserUpdate = false;
}
resetMockAccounts();

export function makeLegacyAccount(username: string) {
  const account = accounts.get(username);
  if (account) delete account.displayUsername;
}

export function rejectNextUserUpdate() {
  rejectUserUpdate = true;
}

function normalizeUsername(value: unknown) {
  const username = String(value ?? '').trim().normalize('NFKC').toLowerCase();
  return /^[a-z0-9_]{3,24}$/.test(username) ? username : null;
}

function accountIndex(username: string) {
  return Math.max(0, usernames.indexOf(username));
}

export function testUser(index = 0, username = usernames[index], id = ids[index], displayUsername?: string) {
  return {
    id,
    email: `${username}@accounts.wni.invalid`,
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: { username, ...(displayUsername ? { display_username: displayUsername } : {}) },
    created_at: '2026-10-01T00:00:00Z',
    email_confirmed_at: '2026-10-01T00:00:00Z',
    identities: [],
  };
}

export function token(index = 0, id = ids[index]) {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: id, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600, iss: `${TEST_URL}/auth/v1` })}.browser-test-signature`;
}

function testSession(account: MockAccount) {
  const index = accountIndex(account.username);
  return {
    access_token: token(index, account.id), token_type: 'bearer', expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: `test-refresh-${account.id}`,
    user: testUser(index, account.username, account.id, account.displayUsername),
  };
}

/** Auth is simulated; room commands can use the actual service and SQL store. */
export async function mockSupabase(context: BrowserContext, execute?: (actor: string, command: CloudCommand) => Promise<ServerResponse>, options?: { dropReply?: (actor: string, command: CloudCommand) => boolean; admin?: (actor: string, body: Record<string, any>) => Promise<{ response: AdminResponse; status?: number }>; social?: (actor: string, command: SocialCommand) => Promise<SocialResponse> }) {
  await context.addInitScript(() => {
    const getItem = Storage.prototype.getItem;
    const setItem = Storage.prototype.setItem;
    Storage.prototype.getItem = function (key: string) {
      if (key === 'wni-nickname') throw new Error('Cloud mode read the legacy guest nickname.');
      return getItem.call(this, key);
    };
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === 'wni-nickname') throw new Error('Cloud mode wrote the legacy guest nickname.');
      return setItem.call(this, key, value);
    };
  });
  await context.routeWebSocket('**/realtime/v1/websocket*', ws => ws.close());
  await context.route(`${TEST_URL}/**`, async route => {
    const request = route.request();
    const url = new URL(request.url());
    const cors = { 'access-control-allow-origin': 'http://localhost:5174', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS' };
    if (request.method() === 'OPTIONS') { await route.fulfill({ status: 204, headers: cors }); return; }
    const body = request.postDataJSON() || {};
    calls.push({ path: url.pathname, body, url: url.toString() });
    const json = (value: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(value) });
    const emailUsername = typeof body.email === 'string' ? body.email.replace(/@accounts\.wni\.invalid$/, '') : '';
    let account = accounts.get(emailUsername) ?? accounts.get(usernames[0])!;
    let index = accountIndex(account.username);
    const jwt = request.headers().authorization?.split(' ')[1];
    let jwtAccount: MockAccount | undefined;
    if (jwt) {
      try {
        const subject = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString()).sub;
        jwtAccount = [...accounts.values()].find(value => value.id === subject);
        account = jwtAccount ?? account;
        index = accountIndex(account.username);
      } catch { /* Public requests have no user JWT. */ }
    }
    if (url.pathname === '/auth/v1/token') {
      if (url.searchParams.get('grant_type') === 'refresh_token') {
        const refreshed = [...accounts.values()].find(value => body.refresh_token === `test-refresh-${value.id}`);
        if (!refreshed) { await json({ code: 'refresh_token_not_found', message: 'Invalid Refresh Token' }, 400); return; }
        await json(testSession(refreshed)); return;
      }
      const requested = accounts.get(emailUsername);
      if (!requested || body.password !== requested.password) {
        await json({ code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400); return;
      }
      await json(testSession(requested)); return;
    }
    if (url.pathname === '/functions/v1/social') {
      if (!jwtAccount) { await json({ ok: false, code: 'INVALID_SESSION', error: 'Masuk kembali.' }, 401); return; }
      await json(options?.social ? await options.social(account.id, body as SocialCommand) : { ok: true, state: { friends: [], incoming: [], outgoing: [], invites: [], messages: [] } }); return;
    }
    if (url.pathname === '/functions/v1/accounts') {
      const username = normalizeUsername(body.username);
      if (body.action !== 'register' || !username || typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 128) {
        await json({ ok: false, code: 'VALIDATION', error: 'Periksa kembali data akunmu.' }, 400); return;
      }
      if (body.action === 'register') {
        if (accounts.has(username)) { await json({ ok: false, code: 'USERNAME_TAKEN', error: 'Username sudah dipakai.' }, 409); return; }
        const id = '40000000-0000-4000-8000-000000000004';
        accounts.set(username, { id, username, displayUsername: String(body.username).trim().normalize('NFKC'), password: body.password });
        await json({ ok: true }); return;
      }
      await json({ ok: false, code: 'VALIDATION', error: 'Aksi akun tidak dikenal.' }, 400); return;
    }
    if (url.pathname === '/auth/v1/logout') { await json({}); return; }
    if (url.pathname === '/auth/v1/user') {
      if (request.method() === 'PUT') {
        if (rejectUserUpdate) {
          rejectUserUpdate = false;
          await json({ code: 'unexpected_failure', message: 'Metadata update failed' }, 500); return;
        }
        const displayUsername = body.data?.display_username;
        if (typeof displayUsername === 'string') account.displayUsername = displayUsername;
      }
      await json(testUser(index, account.username, account.id, account.displayUsername)); return;
    }
    if (url.pathname === '/functions/v1/admin') {
      if (!jwtAccount) { await json({ ok: false, code: 'INVALID_SESSION' }, 401); return; }
      if (options?.admin) { const result = await options.admin(account.id, body); await json(result.response, result.status ?? 200); return; }
      if (body.action === 'me') { await json({ ok: true, access: { isAdmin: false, suspended: false, showAdminBadge: true }, cardCopies: {} }); return; }
      await json({ ok: false, code: 'FORBIDDEN' }, 403); return;
    }
    if (url.pathname === '/functions/v1/game') {
      if (!jwt || !jwtAccount) { await json({ ok: false, code: 'INVALID_SESSION' }, 401); return; }
      const response = execute ? await execute(account.id, body) : { ok: true };
      if (options?.dropReply?.(account.id, body)) { await route.abort('failed'); return; }
      await json(response); return;
    }
    await json({ error: `Unexpected mocked path: ${url.pathname}` }, 404);
  });
}
