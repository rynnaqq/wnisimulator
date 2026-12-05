import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, createInflate, createBrotliDecompress } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { handleRequest } from '../cloudflare/gateway/index.ts';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.ttf': 'font/ttf', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream',
  '.ktx2': 'image/ktx2', '.webmanifest': 'application/manifest+json',
};
const HOP_HEADERS = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade']);

function loopbackOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Local upstreams must use an HTTP origin on 127.0.0.1.');
  }
  return url.origin;
}

function cleanHeaders(source) {
  const headers = new Headers(source);
  const excluded = new Set([...HOP_HEADERS, ...(headers.get('connection') ?? '').split(',').map(value => value.trim().toLowerCase())]);
  for (const name of excluded) headers.delete(name);
  return headers;
}

function trustedHeaders(request, publicOrigin) {
  const headers = cleanHeaders(request.headers);
  headers.set('Host', new URL(publicOrigin).host);
  headers.set('CF-Connecting-IP', '127.0.0.1');
  headers.set('X-Forwarded-For', '127.0.0.1');
  headers.set('X-Real-IP', '127.0.0.1');
  headers.set('X-Forwarded-Host', new URL(publicOrigin).host);
  headers.set('X-Forwarded-Proto', 'http');
  headers.set('Accept-Encoding', 'identity');
  return headers;
}

// Native HTTP preserves the public Host header needed by website CSRF checks.
// Decode upstream compression explicitly so headers always match streamed bytes.
async function proxy(request, targetOrigin, publicOrigin) {
  const source = new URL(request.url);
  const target = new URL(`${source.pathname}${source.search}`, targetOrigin);
  return new Promise((resolve, reject) => {
    const upstream = http.request(target, {
      method: request.method,
      headers: Object.fromEntries(trustedHeaders(request, publicOrigin)),
    }, response => {
      const headers = new Headers();
      for (let i = 0; i < response.rawHeaders.length; i += 2) headers.append(response.rawHeaders[i], response.rawHeaders[i + 1]);
      const location = headers.get('location');
      if (location) {
        try {
          const redirect = new URL(location, target);
          if (redirect.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(redirect.hostname) && redirect.port === target.port) {
            headers.set('location', `${publicOrigin}${redirect.pathname}${redirect.search}${redirect.hash}`);
          }
        } catch { /* Preserve unrelated upstream redirects. */ }
      }
      const encoding = headers.get('content-encoding');
      const decode = encoding === 'gzip' ? createGunzip() : encoding === 'deflate' ? createInflate() : encoding === 'br' ? createBrotliDecompress() : null;
      if (decode) {
        headers.delete('content-encoding');
        headers.delete('content-length');
        response.on('error', error => decode.destroy(error));
        response.pipe(decode);
      }
      const status = response.statusCode ?? 502;
      const noBody = request.method === 'HEAD' || [204, 205, 304].includes(status);
      if (noBody) response.resume();
      resolve(new Response(noBody ? null : Readable.toWeb(decode ?? response), { status, headers: cleanHeaders(headers) }));
    });
    upstream.on('error', reject);
    upstream.setTimeout(120000, () => upstream.destroy(new Error('Local upstream timed out.')));
    if (request.body) void pipeline(Readable.fromWeb(request.body), upstream).catch(reject);
    else upstream.end();
  });
}

function notFound() { return new Response(null, { status: 404 }); }

async function staticGame(request, gameDirectory) {
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  let relative;
  try { relative = decodeURIComponent(new URL(request.url).pathname.slice('/game/'.length)); }
  catch { return notFound(); }
  const segments = relative.split('/');
  if (segments.some(segment => segment.startsWith('.') || segment.includes('\\') || segment.includes(':') || segment.includes('\0'))) return notFound();
  const extension = path.extname(relative).toLowerCase();
  if (extension && !MIME[extension]) return notFound();
  let filename = path.resolve(gameDirectory, relative || 'index.html');
  if (!filename.startsWith(`${gameDirectory}${path.sep}`)) return notFound();
  try {
    if (!fs.statSync(filename).isFile()) filename = path.join(gameDirectory, 'index.html');
  } catch {
    if (extension) return notFound();
    filename = path.join(gameDirectory, 'index.html');
  }
  const actual = await fs.promises.realpath(filename).catch(() => null);
  if (!actual || !actual.startsWith(`${gameDirectory}${path.sep}`)) return notFound();
  const headers = { 'Content-Type': MIME[path.extname(actual).toLowerCase()] ?? 'application/octet-stream' };
  return new Response(request.method === 'HEAD' ? null : Readable.toWeb(fs.createReadStream(actual)), { headers });
}

function rejectUpgrade(socket, status) {
  const reason = http.STATUS_CODES[status];
  socket.end(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

export async function startLocalGateway({
  host = '127.0.0.1', port = 8788, websiteOrigin = 'http://127.0.0.1:3000',
  gameDirectory, gameServerOrigin = 'http://127.0.0.1:3001', databasePath,
  betaAccessCode, betaSessionSecret,
}) {
  if (host !== '127.0.0.1') throw new Error('The local gateway must bind to 127.0.0.1.');
  if (!path.isAbsolute(gameDirectory ?? '') || !path.isAbsolute(databasePath ?? '')) throw new Error('Local paths must be absolute.');
  if (!betaAccessCode || betaAccessCode.length > 256 || typeof betaSessionSecret !== 'string' || betaSessionSecret.length < 32) throw new Error('Configure private beta secrets before starting.');
  websiteOrigin = loopbackOrigin(websiteOrigin);
  gameServerOrigin = loopbackOrigin(gameServerOrigin);
  gameDirectory = await fs.promises.realpath(gameDirectory);
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  const database = new DatabaseSync(databasePath);
  database.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS beta_attempts (ip_hash TEXT PRIMARY KEY, window_start INTEGER NOT NULL, attempts INTEGER NOT NULL)');
  const DB = {
    prepare(sql) {
      return { bind(...values) { return { async first() { return database.prepare(sql).get(...values) ?? null; } }; } };
    },
  };
  let origin;
  const connections = new Set();
  const env = {
    DB, BETA_ACCESS_CODE: betaAccessCode, BETA_SESSION_SECRET: betaSessionSecret,
    WEBSITE: { fetch: request => proxy(request, websiteOrigin, origin) },
  };
  function webRequest(request, pathname = request.url, includeBody = true) {
    const headers = new Headers();
    for (let i = 0; i < request.rawHeaders.length; i += 2) headers.append(request.rawHeaders[i], request.rawHeaders[i + 1]);
    headers.set('CF-Connecting-IP', '127.0.0.1');
    const body = includeBody && !['GET', 'HEAD'].includes(request.method ?? 'GET') ? Readable.toWeb(request) : null;
    return new Request(new URL(pathname, origin), { method: request.method, headers, ...(body ? { body, duplex: 'half' } : {}) });
  }
  async function socketAccess(request) {
    return handleRequest({ request: webRequest(request, '/game/__socket', false), env, next: async () => new Response(null, { status: 204 }) });
  }
  const server = http.createServer(async (request, response) => {
    try {
      if (request.headers.host !== new URL(origin).host || !request.url?.startsWith('/') || request.url.startsWith('//')) {
        response.writeHead(400).end(); return;
      }
      if (/^\/game(?:\/|%2f|%5c)/i.test(request.url) && /%(?:2e|2f|5c|25)|\\/i.test(request.url.split('?')[0])) {
        response.writeHead(400).end(); return;
      }
      if (/\/(?:\.[^/]+|node_modules)(?:\/|$)/.test(request.url.split('?')[0])) {
        response.writeHead(404).end(); return;
      }
      const incoming = webRequest(request);
      const pathname = new URL(incoming.url).pathname;
      let result;
      if (pathname === '/socket.io' || pathname.startsWith('/socket.io/')) {
        const access = await socketAccess(request);
        result = access.status === 204 ? await proxy(incoming, gameServerOrigin, origin) : access;
      } else {
        result = await handleRequest({ request: incoming, env, next: () => staticGame(incoming, gameDirectory) });
      }
      response.statusCode = result.status;
      for (const [key, value] of result.headers) if (key !== 'set-cookie') response.setHeader(key, value);
      const cookies = result.headers.getSetCookie();
      if (cookies.length) response.setHeader('Set-Cookie', cookies);
      if (result.body && request.method !== 'HEAD') await pipeline(Readable.fromWeb(result.body), response);
      else response.end();
    } catch {
      if (!response.headersSent) response.writeHead(502, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
      response.end('Layanan lokal sementara tidak tersedia.');
    }
  });
  server.on('connection', socket => {
    connections.add(socket);
    socket.on('close', () => connections.delete(socket));
    socket.on('error', () => {});
  });
  server.on('upgrade', async (request, socket, head) => {
    try {
      if (request.headers.host !== new URL(origin).host) return rejectUpgrade(socket, 400);
      if (request.headers.origin && request.headers.origin !== origin) return rejectUpgrade(socket, 403);
      const pathname = new URL(request.url, origin).pathname;
      let upstreamOrigin;
      if (pathname === '/socket.io' || pathname.startsWith('/socket.io/')) {
        if ((await socketAccess(request)).status !== 204) return rejectUpgrade(socket, 401);
        upstreamOrigin = gameServerOrigin;
      } else if (pathname === '/_next/hmr' || pathname === '/_next/webpack-hmr') upstreamOrigin = websiteOrigin;
      else return rejectUpgrade(socket, 404);
      const headers = Object.fromEntries(trustedHeaders(webRequest(request, request.url, false), origin));
      headers.connection = 'Upgrade';
      headers.upgrade = 'websocket';
      const upstream = http.request(new URL(request.url, upstreamOrigin), { method: 'GET', headers });
      upstream.once('upgrade', (upstreamResponse, upstreamSocket, upstreamHead) => {
        connections.add(upstreamSocket);
        upstreamSocket.once('close', () => connections.delete(upstreamSocket));
        upstreamSocket.on('error', () => socket.destroy());
        socket.on('error', () => upstreamSocket.destroy());
        socket.once('close', () => upstreamSocket.destroy());
        let handshake = `HTTP/1.1 ${upstreamResponse.statusCode} ${upstreamResponse.statusMessage}\r\n`;
        for (let i = 0; i < upstreamResponse.rawHeaders.length; i += 2) handshake += `${upstreamResponse.rawHeaders[i]}: ${upstreamResponse.rawHeaders[i + 1]}\r\n`;
        socket.write(`${handshake}\r\n`);
        if (upstreamHead.length) socket.write(upstreamHead);
        if (head.length) upstreamSocket.write(head);
        upstreamSocket.pipe(socket).pipe(upstreamSocket);
      });
      upstream.once('response', upstreamResponse => { upstreamResponse.resume(); rejectUpgrade(socket, upstreamResponse.statusCode ?? 502); });
      upstream.once('error', () => rejectUpgrade(socket, 502));
      upstream.end();
    } catch { rejectUpgrade(socket, 502); }
  });
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, resolve);
    });
  } catch (error) { database.close(); throw error; }
  origin = `http://${host}:${server.address().port}`;
  return {
    server, origin,
    async close() {
      for (const connection of connections) connection.destroy();
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      database.close();
    },
  };
}
