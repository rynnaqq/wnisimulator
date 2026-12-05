import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleRequest, type D1DatabaseLike, type GatewayEnv } from '../../cloudflare/gateway/index.ts';

const ACCESS_CODE = 'dummy-beta-code';
const SESSION_SECRET = 'test-session-secret-that-is-at-least-32-characters';

class MemoryD1 implements D1DatabaseLike {
  readonly attempts = new Map<string, { attempts: number; windowStart: number }>();
  fail = false;

  prepare(sql: string) {
    const database = this;
    let values: unknown[] = [];
    return {
      bind(...args: unknown[]) {
        values = args;
        return this;
      },
      async first<T>() {
        if (database.fail) throw new Error('private database failure');
        if (!sql.includes('INSERT INTO beta_attempts') || !sql.includes('ON CONFLICT')) {
          throw new Error('unexpected gateway query');
        }
        const key = String(values[0]);
        const attemptAt = Number(values[1]);
        const existing = database.attempts.get(key);
        const entry = !existing || attemptAt - existing.windowStart >= 600_000
          ? { attempts: 1, windowStart: attemptAt }
          : { attempts: existing.attempts + 1, windowStart: existing.windowStart };
        database.attempts.set(key, entry);
        return { attempts: entry.attempts, window_start: entry.windowStart } as T;
      },
    };
  }
}

function createEnv(overrides: Partial<GatewayEnv> = {}): GatewayEnv {
  return {
    DB: new MemoryD1(),
    WEBSITE: {
      fetch: async (request: Request) => new Response(`website:${new URL(request.url).pathname}`),
    },
    BETA_ACCESS_CODE: ACCESS_CODE,
    BETA_SESSION_SECRET: SESSION_SECRET,
    ...overrides,
  };
}

function makeRequest(path: string, init: RequestInit = {}): Request {
  return new Request(`https://beta.example${path}`, init);
}

function accessRequest(body: unknown, init: RequestInit = {}): Request {
  return makeRequest('/api/beta/access', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: {
      Origin: 'https://beta.example',
      'Content-Type': 'application/json',
      'CF-Connecting-IP': '203.0.113.9',
      ...init.headers,
    },
    ...init,
  });
}

async function invoke(request: Request, env = createEnv(), next = async () => new Response('game-file')) {
  return handleRequest({ request, env, next });
}

function cookieValue(response: Response): string {
  const header = response.headers.get('Set-Cookie');
  if (!header) throw new Error('missing session cookie');
  return header.split(';', 1)[0];
}

afterEach(() => {
  vi.useRealTimers();
});

describe('beta access endpoint', () => {
  it('rejects a wrong code without exposing configured secrets', async () => {
    const response = await invoke(accessRequest({ code: 'wrong-code' }));
    const body = await response.text();

    expect(response.status).toBe(401);
    expect(JSON.parse(body)).toEqual({ ok: false, message: 'Kode akses tidak valid.' });
    expect(body).not.toContain(ACCESS_CODE);
    expect(body).not.toContain(SESSION_SECRET);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('issues an eight-hour secure session and preserves a safe game return path', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-19T00:00:00.000Z'));

    const response = await invoke(accessRequest({
      code: ACCESS_CODE,
      returnTo: '/game/?room=ABC234&mode=invite',
    }));
    const body = await response.json();
    const cookie = response.headers.get('Set-Cookie') ?? '';

    expect(response.status).toBe(200);
    expect(body).toEqual({ ok: true, redirectTo: '/game/?room=ABC234&mode=invite' });
    expect(cookie).toContain('beta_session=');
    expect(cookie).toContain('Max-Age=28800');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/');
    expect(cookie).not.toContain(ACCESS_CODE);
  });

  it('rejects unsafe return targets instead of creating an open redirect', async () => {
    for (const returnTo of [
      'https://evil.example/game/',
      '//evil.example/game/',
      '/game/%2e%2e/admin',
      '/game/%2F%2Fevil.example',
      '/game\\..\\admin',
      '/other',
    ]) {
      const response = await invoke(accessRequest({ code: ACCESS_CODE, returnTo }));
      expect(response.status, returnTo).toBe(400);
      expect(await response.json()).toEqual({ ok: false, message: 'Permintaan tidak valid.' });
    }
  });

  it('enforces same-origin requests, method, media type, body size, JSON, and field types', async () => {
    const forbidden = await invoke(accessRequest({ code: ACCESS_CODE }, {
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    }));
    const missingOrigin = await invoke(accessRequest({ code: ACCESS_CODE }, {
      headers: { 'Content-Type': 'application/json' },
    }));
    const method = await invoke(makeRequest('/api/beta/access', { method: 'GET' }));
    const mediaType = await invoke(accessRequest('{}', {
      headers: { Origin: 'https://beta.example', 'Content-Type': 'text/plain' },
    }));
    const oversized = await invoke(accessRequest(JSON.stringify({ code: 'x'.repeat(2100) })));
    const malformed = await invoke(accessRequest('{'));
    const wrongType = await invoke(accessRequest({ code: 1234 }));
    const extraField = await invoke(accessRequest({ code: ACCESS_CODE, admin: true }));

    expect(forbidden.status).toBe(403);
    expect(missingOrigin.status).toBe(403);
    expect(method.status).toBe(405);
    expect(method.headers.get('Allow')).toBe('POST');
    expect(mediaType.status).toBe(415);
    expect(oversized.status).toBe(413);
    expect(malformed.status).toBe(400);
    expect(wrongType.status).toBe(400);
    expect(extraField.status).toBe(400);
  });

  it('atomically limits an IP to ten attempts per ten-minute window', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-19T00:05:00.000Z'));
    const env = createEnv();

    for (let attempt = 1; attempt <= 10; attempt += 1) {
      const response = await invoke(accessRequest({ code: 'wrong-code' }), env);
      expect(response.status, `attempt ${attempt}`).toBe(401);
    }
    const limited = await invoke(accessRequest({ code: ACCESS_CODE }), env);

    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBe('600');
    expect(await limited.json()).toEqual({ ok: false, message: 'Terlalu banyak percobaan. Coba lagi nanti.' });
  });

  it('does not reset the attempt window at a wall-clock ten-minute boundary', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-19T00:09:59.000Z'));
    const env = createEnv();
    for (let attempt = 1; attempt <= 10; attempt += 1) {
      expect((await invoke(accessRequest({ code: 'wrong-code' }), env)).status).toBe(401);
    }

    vi.setSystemTime(new Date('2026-10-19T00:10:01.000Z'));
    const limited = await invoke(accessRequest({ code: ACCESS_CODE }), env);

    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBe('598');
  });

  it('fails closed with generic errors when secrets or D1 are unavailable', async () => {
    const missingSecret = await invoke(accessRequest({ code: ACCESS_CODE }), createEnv({ BETA_SESSION_SECRET: '' }));
    const database = new MemoryD1();
    database.fail = true;
    const failedDatabase = await invoke(accessRequest({ code: ACCESS_CODE }), createEnv({ DB: database }));

    expect(missingSecret.status).toBe(503);
    expect(failedDatabase.status).toBe(503);
    expect(await failedDatabase.text()).not.toContain('private database failure');
  });

  it('omits Secure only for localhost HTTP development', async () => {
    const request = new Request('http://localhost:8788/api/beta/access', {
      method: 'POST',
      body: JSON.stringify({ code: ACCESS_CODE }),
      headers: { Origin: 'http://localhost:8788', 'Content-Type': 'application/json' },
    });
    const response = await invoke(request);

    expect(response.status).toBe(200);
    expect(response.headers.get('Set-Cookie')).not.toContain('Secure');
  });
});

describe('game namespace gateway', () => {
  it('canonicalizes /game while preserving its query', async () => {
    const response = await invoke(makeRequest('/game?room=ABC234'));

    expect(response.status).toBe(308);
    expect(response.headers.get('Location')).toBe('/game/?room=ABC234');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('redirects unauthorized HTML navigation and denies direct static asset fetches', async () => {
    let nextCalls = 0;
    const next = async () => {
      nextCalls += 1;
      return new Response('should not run');
    };
    const navigation = await invoke(makeRequest('/game/room?room=ABC234', {
      headers: { Accept: 'text/html', 'Sec-Fetch-Mode': 'navigate' },
    }), createEnv(), next);
    const asset = await invoke(makeRequest('/game/assets/main.js', {
      headers: { Accept: 'application/javascript' },
    }), createEnv(), next);

    expect(navigation.status).toBe(302);
    expect(navigation.headers.get('Location')).toBe('/?play=1&returnTo=%2Fgame%2Froom%3Froom%3DABC234');
    expect(asset.status).toBe(401);
    expect(asset.headers.get('Cache-Control')).toBe('no-store');
    expect(nextCalls).toBe(0);
  });

  it('rejects encoded slash, backslash, and dot traversal variants in the game namespace', async () => {
    for (const path of ['/game%2Fassets/main.js', '/game%5cassets/main.js', '/game/%2e%2e%2Fprivate']) {
      const response = await invoke(makeRequest(path));
      expect(response.status, path).toBe(400);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    }
  });

  it('rejects tampered and expired sessions before static content is read', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-19T00:00:00.000Z'));
    const env = createEnv();
    const access = await invoke(accessRequest({ code: ACCESS_CODE }), env);
    const cookie = cookieValue(access);
    const replacement = cookie.endsWith('A') ? 'B' : 'A';
    const tampered = `${cookie.slice(0, -1)}${replacement}`;
    let nextCalls = 0;
    const next = async () => {
      nextCalls += 1;
      return new Response('game-file');
    };

    const bad = await invoke(makeRequest('/game/assets/main.js', { headers: { Cookie: tampered } }), env, next);
    vi.setSystemTime(new Date('2026-10-19T08:00:01.000Z'));
    const expired = await invoke(makeRequest('/game/', {
      headers: { Cookie: cookie, Accept: 'text/html', 'Sec-Fetch-Mode': 'navigate' },
    }), env, next);

    expect(bad.status).toBe(401);
    expect(expired.status).toBe(302);
    expect(nextCalls).toBe(0);
  });

  it('serves authorized game files through Pages with private no-store caching', async () => {
    const env = createEnv();
    const access = await invoke(accessRequest({ code: ACCESS_CODE }), env);
    const cookie = cookieValue(access);
    const response = await invoke(makeRequest('/game/assets/main.js', {
      headers: { Cookie: cookie },
    }), env, async () => new Response('game-file', {
      headers: { 'Cache-Control': 'public, max-age=31536000', ETag: 'public-tag' },
    }));

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('game-file');
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });
});

describe('website proxy boundary', () => {
  it('forwards every non-gateway path only to the configured website service', async () => {
    const env = createEnv({
      WEBSITE: {
        fetch: async (request: Request) => new Response(`proxied:${request.method}:${new URL(request.url).pathname}`),
      },
    });
    let nextCalls = 0;
    const response = await invoke(makeRequest('/news/latest?lang=id', { method: 'HEAD' }), env, async () => {
      nextCalls += 1;
      return new Response('pages');
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Length')).toBeNull();
    expect(nextCalls).toBe(0);
  });

  it('replaces spoofable forwarding headers with the trusted Cloudflare address', async () => {
    const env = createEnv({
      WEBSITE: {
        fetch: async (request: Request) => new Response(JSON.stringify({
          body: await request.text(),
          cookie: request.headers.get('Cookie'),
          forwardedFor: request.headers.get('X-Forwarded-For'),
          origin: request.headers.get('Origin'),
          realIp: request.headers.get('X-Real-IP'),
        }), { headers: { 'Content-Type': 'application/json' } }),
      },
    });
    const response = await invoke(makeRequest('/api/brief', {
      method: 'POST',
      body: JSON.stringify({ project: 'website' }),
      headers: {
        'CF-Connecting-IP': '203.0.113.42',
        Cookie: 'session=preserved',
        Origin: 'https://beta.example',
        'X-Forwarded-For': '198.51.100.7, 10.0.0.1',
        'X-Real-IP': '198.51.100.8',
      },
    }), env);

    expect(await response.json()).toEqual({
      body: '{"project":"website"}',
      cookie: 'session=preserved',
      forwardedFor: '203.0.113.42',
      origin: 'https://beta.example',
      realIp: '203.0.113.42',
    });
  });

  it('uses a fixed unknown address when Cloudflare does not provide one', async () => {
    const env = createEnv({
      WEBSITE: {
        fetch: async (request: Request) => new Response(JSON.stringify({
          forwardedFor: request.headers.get('X-Forwarded-For'),
          realIp: request.headers.get('X-Real-IP'),
        }), { headers: { 'Content-Type': 'application/json' } }),
      },
    });
    const response = await invoke(makeRequest('/', {
      headers: {
        'X-Forwarded-For': '198.51.100.7',
        'X-Real-IP': '198.51.100.8',
      },
    }), env);

    expect(await response.json()).toEqual({
      forwardedFor: 'unknown',
      realIp: 'unknown',
    });
  });

  it.each([
    ['Worker exceeded CPU time limit.', 'cpu-limit'],
    ['CPU limit exceeded while handling request', 'cpu-limit'],
    ['Worker exceeded memory limit.', 'memory-limit'],
    ['Memory limit exceeded while handling request', 'memory-limit'],
    ['Worker exceeded resource limits', 'resource-limit'],
  ])('classifies an upstream %s failure without reflecting its message', async (message, classification) => {
    const env = createEnv({
      WEBSITE: {
        fetch: async () => { throw new Error(message); },
      },
    });

    const response = await invoke(makeRequest('/api/admin/projects'), env);
    const body = await response.text();

    expect(response.status).toBe(503);
    expect(response.headers.get('X-Upstream-Failure')).toBe(classification);
    expect(JSON.parse(body)).toEqual({ ok: false, message: 'Layanan sementara tidak tersedia.' });
    expect(body).not.toContain(message);
  });

  it('uses an unavailable classification without leaking unknown upstream details', async () => {
    const privateDetail = 'private-database-value-must-not-leak';
    const env = createEnv({
      WEBSITE: {
        fetch: async () => {
          const error = new Error(`unexpected failure: ${privateDetail}`);
          error.name = `PrivateError:${privateDetail}`;
          throw error;
        },
      },
    });

    const response = await invoke(makeRequest('/'), env);
    const serialized = `${response.headers.get('X-Upstream-Failure')} ${await response.text()}`;

    expect(response.status).toBe(503);
    expect(response.headers.get('X-Upstream-Failure')).toBe('unavailable');
    expect(serialized).not.toContain(privateDetail);
    expect(serialized).not.toContain('PrivateError');
  });

  it('fails closed when the website service binding is absent', async () => {
    const response = await invoke(makeRequest('/'), createEnv({ WEBSITE: undefined as unknown as GatewayEnv['WEBSITE'] }));

    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });
});
