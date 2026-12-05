import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { connect } from 'node:net';
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { startLocalGateway } from '../scripts/local-gateway.mjs';

const ACCESS_CODE = 'dummy-local-beta-code';
const SESSION_SECRET = 'dummy-local-session-secret-with-32-bytes-minimum';

type Closeable = { close(): Promise<void> };
const closeables: Closeable[] = [];
const temporaryDirectories: string[] = [];

async function body(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

async function mockServer(
  handler: (request: IncomingMessage, response: ServerResponse) => void | Promise<void>,
): Promise<{ server: ReturnType<typeof createServer>; origin: string; close(): Promise<void> }> {
  const server = createServer((request, response) => {
    void Promise.resolve(handler(request, response)).catch(() => {
      response.writeHead(500).end('mock failure');
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('missing mock address');
  return {
    server,
    origin: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
      server.closeAllConnections();
    }),
  };
}

async function fixtureDirectory(): Promise<{ root: string; game: string; database: string }> {
  const root = await mkdtemp(path.join(tmpdir(), 'wni-local-gateway-'));
  temporaryDirectories.push(root);
  const game = path.join(root, 'dist', 'local', 'game');
  await mkdir(path.join(game, 'assets'), { recursive: true });
  await mkdir(path.join(game, '.tmp'), { recursive: true });
  await writeFile(path.join(game, 'index.html'), '<!doctype html><title>Local game</title>');
  await writeFile(path.join(game, 'assets', 'app.js'), 'globalThis.LOCAL_GAME = true;');
  await writeFile(path.join(game, '.tmp', 'private.txt'), 'private');
  await writeFile(path.join(game, 'source.ts'), 'export const privateSource = true;');
  return { root, game, database: path.join(root, 'private.beta.sqlite') };
}

async function startFixture(options: {
  nextHandler?: (request: IncomingMessage, response: ServerResponse) => void | Promise<void>;
  gameHandler?: (request: IncomingMessage, response: ServerResponse) => void | Promise<void>;
} = {}) {
  const files = await fixtureDirectory();
  const next = await mockServer(options.nextHandler ?? ((_request, response) => { response.end('next'); }));
  const game = await mockServer(options.gameHandler ?? ((_request, response) => { response.end('socket'); }));
  closeables.push(next, game);
  const gateway = await startLocalGateway({
    host: '127.0.0.1',
    port: 0,
    websiteOrigin: next.origin,
    gameDirectory: files.game,
    gameServerOrigin: game.origin,
    databasePath: files.database,
    betaAccessCode: ACCESS_CODE,
    betaSessionSecret: SESSION_SECRET,
  });
  closeables.push(gateway);
  return { files, next, game, gateway };
}

async function betaCookie(origin: string): Promise<string> {
  const response = await fetch(`${origin}/api/beta/access`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: ACCESS_CODE, returnTo: '/game/' }),
  });
  expect(response.status).toBe(200);
  return (response.headers.get('set-cookie') ?? '').split(';', 1)[0];
}

async function rawUpgrade(origin: string, pathname: string, headers: Record<string, string> = {}): Promise<string> {
  const url = new URL(origin);
  return new Promise((resolve, reject) => {
    const socket = connect(Number(url.port), url.hostname);
    const chunks: Buffer[] = [];
    socket.setTimeout(3_000, () => socket.destroy(new Error('upgrade timeout')));
    socket.on('error', reject);
    socket.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    socket.on('close', () => resolve(Buffer.concat(chunks).toString('utf8')));
    socket.on('connect', () => {
      const fields = {
        Host: url.host,
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        ...headers,
      };
      const serialized = Object.entries(fields).map(([name, value]) => `${name}: ${value}`).join('\r\n');
      socket.end(`GET ${pathname} HTTP/1.1\r\n${serialized}\r\n\r\n`);
    });
  });
}

afterEach(async () => {
  while (closeables.length > 0) await closeables.pop()?.close();
  while (temporaryDirectories.length > 0) {
    const directory = temporaryDirectories.pop();
    if (directory && path.basename(directory).startsWith('wni-local-gateway-')) {
      await rm(directory, { recursive: true, force: true });
    }
  }
});

describe('local integrated gateway', () => {
  it('proxies website streams with the public origin and trusted loopback forwarding headers', async () => {
    const { gateway } = await startFixture({
      nextHandler: async (request, response) => {
        if (request.url === '/redirect') {
          response.writeHead(303, { Location: `http://localhost:${request.socket.localPort}/kontak?terkirim=1` }).end();
          return;
        }
        if (request.url === '/compressed') {
          const encoded = gzipSync('decoded safely');
          response.writeHead(200, {
            'Content-Encoding': 'gzip',
            'Content-Length': encoded.byteLength,
            'Content-Type': 'text/plain',
          }).end(encoded);
          return;
        }
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify({
          acceptEncoding: request.headers['accept-encoding'],
          body: await body(request),
          cookie: request.headers.cookie,
          forwardedFor: request.headers['x-forwarded-for'],
          host: request.headers.host,
          origin: request.headers.origin,
          realIp: request.headers['x-real-ip'],
        }));
      },
    });
    const response = await fetch(`${gateway.origin}/api/echo`, {
      method: 'POST',
      headers: {
        Cookie: 'site_session=preserved',
        Origin: gateway.origin,
        'Content-Type': 'text/plain',
        'X-Forwarded-For': '198.51.100.9',
      },
      body: 'streamed request body',
    });

    expect(await response.json()).toEqual({
      acceptEncoding: 'identity',
      body: 'streamed request body',
      cookie: 'site_session=preserved',
      forwardedFor: '127.0.0.1',
      host: new URL(gateway.origin).host,
      origin: gateway.origin,
      realIp: '127.0.0.1',
    });

    const compressed = await fetch(`${gateway.origin}/compressed`);
    expect(await compressed.text()).toBe('decoded safely');
    expect(compressed.headers.get('content-encoding')).toBeNull();
    expect(compressed.headers.get('content-length')).toBeNull();
    const redirected = await fetch(`${gateway.origin}/redirect`, { redirect: 'manual' });
    expect(redirected.status).toBe(303);
    expect(redirected.headers.get('location')).toBe(`${gateway.origin}/kontak?terkirim=1`);
  });

  it('reuses the beta gate before serving static game files and hides private paths', async () => {
    const { gateway } = await startFixture();
    const unauthorized = await fetch(`${gateway.origin}/game/assets/app.js`);
    expect(unauthorized.status).toBe(401);

    const wrong = await fetch(`${gateway.origin}/api/beta/access`, {
      method: 'POST',
      headers: { Origin: gateway.origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'wrong' }),
    });
    expect(wrong.status).toBe(401);

    const cookie = await betaCookie(gateway.origin);
    const asset = await fetch(`${gateway.origin}/game/assets/app.js`, { headers: { Cookie: cookie } });
    expect(asset.status).toBe(200);
    expect(asset.headers.get('content-type')).toContain('text/javascript');
    expect(await asset.text()).toContain('LOCAL_GAME');

    const route = await fetch(`${gateway.origin}/game/room/demo`, { headers: { Cookie: cookie } });
    expect(route.status).toBe(200);
    expect(await route.text()).toContain('Local game');

    for (const privatePath of ['/game/.tmp/private.txt', '/game/source.ts', '/game/package.json']) {
      const response = await fetch(`${gateway.origin}${privatePath}`, { headers: { Cookie: cookie } });
      expect(response.status, privatePath).toBe(404);
      expect(await response.text()).not.toContain('private');
    }
  });

  it('beta-gates Socket.IO polling and websocket upgrades', async () => {
    let upgradedCookie = '';
    const fixture = await startFixture({
      gameHandler: async (request, response) => {
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify({ cookie: request.headers.cookie, path: request.url }));
      },
    });
    fixture.game.server.on('upgrade', (request, socket) => {
      upgradedCookie = request.headers.cookie ?? '';
      socket.end('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
    });

    const deniedPolling = await fetch(`${fixture.gateway.origin}/socket.io/?EIO=4&transport=polling`);
    expect(deniedPolling.status).toBe(401);
    const deniedUpgrade = await rawUpgrade(fixture.gateway.origin, '/socket.io/?EIO=4&transport=websocket');
    expect(deniedUpgrade).toContain('401 Unauthorized');

    const cookie = await betaCookie(fixture.gateway.origin);
    const polling = await fetch(`${fixture.gateway.origin}/socket.io/?EIO=4&transport=polling`, {
      headers: { Cookie: cookie, Origin: fixture.gateway.origin },
    });
    expect(polling.status).toBe(200);
    expect(await polling.json()).toEqual({
      cookie,
      path: '/socket.io/?EIO=4&transport=polling',
    });

    const upgraded = await rawUpgrade(fixture.gateway.origin, '/socket.io/?EIO=4&transport=websocket', {
      Cookie: cookie,
      Origin: fixture.gateway.origin,
    });
    expect(upgraded).toContain('101 Switching Protocols');
    expect(upgradedCookie).toBe(cookie);
  });

  it('forwards only same-origin Next HMR upgrades and rejects unknown upgrade paths', async () => {
    let hmrOrigin = '';
    const fixture = await startFixture();
    fixture.next.server.on('upgrade', (request, socket) => {
      hmrOrigin = request.headers.origin ?? '';
      socket.end('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
    });

    for (const pathname of ['/_next/hmr', '/_next/webpack-hmr']) {
      const accepted = await rawUpgrade(fixture.gateway.origin, pathname, {
        Origin: fixture.gateway.origin,
      });
      expect(accepted).toContain('101 Switching Protocols');
    }
    expect(hmrOrigin).toBe(fixture.gateway.origin);

    const foreign = await rawUpgrade(fixture.gateway.origin, '/_next/webpack-hmr', {
      Origin: 'http://evil.example',
    });
    expect(foreign).toContain('403 Forbidden');

    const unknown = await rawUpgrade(fixture.gateway.origin, '/private-upgrade');
    expect(unknown).toContain('404 Not Found');
  });
});
