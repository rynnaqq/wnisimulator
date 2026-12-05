import fs from 'node:fs';
import crypto from 'node:crypto';
import { cloudflareApi, readCloudState } from './cloudflare-client.mjs';

const state = readCloudState();
const origin = `https://${state.subdomain}`;
const variables = {};
for (const line of fs.readFileSync(new URL('../../Website/.env.local', import.meta.url), 'utf8').split(/\r?\n/)) {
  const match = line.match(/^([A-Z_]+)=(.*)$/); if (match) variables[match[1]] = match[2].replace(/^(["'])(.*)\1$/, '$2');
}
const code = JSON.parse(fs.readFileSync(new URL('../.tmp/integration-secrets.json', import.meta.url), 'utf8')).BETA_ACCESS_CODE;
const checks = [];
let adminCookie = '';
function ensure(condition, label) { if (!condition) throw new Error(label); }
function status(response, expected, label) { ensure(response.status === expected, `${label}: HTTP ${response.status}, expected ${expected}`); }
async function request(path, { method = 'GET', body, cookie = '', headers = {} } = {}) {
  return fetch(`${origin}${path}`, { method, redirect: 'manual', signal: AbortSignal.timeout(60000), headers: { ...(method !== 'GET' ? { Origin: origin } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
}
async function check(name, work) { await work(); checks.push(name); console.log(JSON.stringify({ check: name, passed: true })); }
try {
  await check('production website routes metadata and security headers', async () => {
    for (const path of ['/', '/?lang=en', '/kontak', '/karya', '/kebijakan-privasi', '/sitemap.xml', '/robots.txt', '/opengraph-image']) {
      const response = await request(path); status(response, 200, path);
      ensure(!response.headers.get('x-robots-tag')?.includes('noindex'), 'Production must not inherit preview noindex');
      ensure(response.headers.get('x-content-type-options') === 'nosniff', 'Production security header missing');
      await response.arrayBuffer();
    }
  });
  await check('production admin authentication and migrated data', async () => {
    status(await request('/api/admin/projects'), 401, 'Anonymous CMS');
    const response = await request('/api/admin/login', { method: 'POST', body: { email: variables.ADMIN_EMAIL, password: variables.ADMIN_PASSWORD } }); status(response, 200, 'Production login');
    const header = response.headers.get('set-cookie') || ''; ensure(/HttpOnly/i.test(header) && /Secure/i.test(header), 'Admin session flags'); adminCookie = header.split(';')[0];
    for (const route of ['projects', 'settings', 'users', 'leads']) {
      const data = await request(`/api/admin/${route}`, { cookie: adminCookie }); status(data, 200, `Admin ${route}`);
      if (route === 'projects') ensure((await data.json()).projects.length >= 8, 'Migrated projects missing');
    }
  });
  await check('production Turnstile rejects official test tokens', async () => {
    const submissionId = `production-verification-${crypto.randomUUID()}`;
    const response = await request('/api/brief', { method: 'POST', body: { name: 'Integration verification', email: 'integration@example.invalid', services: ['website'], message: 'Verification that production protection rejects public dummy tokens.', consent: true, submissionId, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' } });
    if (response.status === 200) {
      await cloudflareApi(`/accounts/${state.accountId}/d1/database/${state.production.databaseId}/query`, { method: 'POST', body: { sql: 'DELETE FROM leads WHERE submission_id = ?', params: [submissionId] } });
      throw new Error('Production accepted a test Turnstile token.');
    }
    status(response, 400, 'Production spam verification');
  });
  await check('production beta gate protects HTML and JavaScript', async () => {
    status(await request('/game/', { headers: { Accept: 'text/html' } }), 302, 'Private game');
    status(await request('/game/assets/private.js'), 401, 'Private game assets');
    status(await request('/api/beta/access', { method: 'POST', body: { code: 'INVALID-PRODUCTION-CHECK' } }), 401, 'Invalid beta code');
    const response = await request('/api/beta/access', { method: 'POST', body: { code } }); status(response, 200, 'Valid beta code');
    const header = response.headers.get('set-cookie') || ''; ensure(/HttpOnly/i.test(header) && /Secure/i.test(header), 'Beta session flags'); const cookie = header.split(';')[0];
    const game = await request('/game/', { cookie }); status(game, 200, 'Authorized game');
    ensure(game.headers.get('cache-control')?.includes('no-store'), 'Private game cache');
    const html = await game.text(); const asset = html.match(/(?:src|href)="(\/game\/assets\/[^"?#]+\.js)"/)?.[1]; ensure(asset, 'Game JavaScript entry');
    status(await request(asset, { cookie }), 200, 'Authorized game asset');
    status(await request(asset), 401, 'Anonymous game asset');
    status(await request(asset, { cookie: `${cookie}corrupt` }), 401, 'Altered beta session');
  });
  await check('production upload round-trip and cleanup', async () => {
    const keys = [];
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS1sAAAAASUVORK5CYII=', 'base64');
    try {
      for (const bytes of [png, Buffer.concat([png, Buffer.alloc(5 * 1024 * 1024 - png.length)])]) {
        const form = new FormData(); form.set('file', new Blob([bytes], { type: 'image/png' }), 'integration-verification.png');
        const response = await fetch(`${origin}/api/admin/upload`, { method: 'POST', headers: { Origin: origin, Cookie: adminCookie }, body: form, signal: AbortSignal.timeout(60000) });
        status(response, 201, 'Production upload'); const { url } = await response.json();
        ensure(/^\/uploads\/[a-f0-9-]+\.png$/.test(url), 'Production upload path'); keys.push(url.slice('/uploads/'.length));
        const image = await request(url); status(image, 200, 'Production stored image');
        const received = Buffer.from(await image.arrayBuffer());
        console.log(JSON.stringify({ uploadBytes: bytes.length, receivedBytes: received.length, contentType: image.headers.get('content-type'), contentEncoding: image.headers.get('content-encoding'), bytesEqual: received.equals(bytes) }));
        ensure(received.equals(bytes), 'Production upload bytes differ');
      }
      status(await request('/'), 200, 'Website after maximum upload');
    } finally {
      for (const key of keys) for (const table of ['upload_chunks', 'upload_objects']) {
        await cloudflareApi(`/accounts/${state.accountId}/d1/database/${state.production.databaseId}/query`, { method: 'POST', body: { sql: `DELETE FROM ${table} WHERE object_key = ?`, params: [key] } });
      }
    }
  });
  await check('private file paths are unavailable', async () => {
    for (const path of ['/.env.local', '/data/ruang.sqlite', '/.tmp/integration-secrets.json', '/cloudflare/worker.ts']) status(await request(path), 404, 'Private source path');
  });
} finally { if (adminCookie) await request('/api/admin/logout', { method: 'POST', cookie: adminCookie }).catch(() => {}); }
fs.writeFileSync(new URL('../.tmp/production-verification.json', import.meta.url), JSON.stringify({ origin, verifiedAt: new Date().toISOString(), checks }, null, 2));
console.log(JSON.stringify({ productionVerified: true, groups: checks.length, origin }));
