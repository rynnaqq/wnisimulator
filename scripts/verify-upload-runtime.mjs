import fs from 'node:fs';
import crypto from 'node:crypto';
import { cloudflareApi, readCloudState } from './cloudflare-client.mjs';

const target = process.argv.find(value => value.startsWith('--target='))?.split('=')[1];
if (!['preview', 'production'].includes(target)) throw new Error('Select preview or production.');
const state = readCloudState();
const origin = target === 'production' ? `https://${state.subdomain}` : state.previewPagesUrl;
const endpoint = `/accounts/${state.accountId}/d1/database/${state[target].databaseId}/query`;
async function query(sql, params = []) { return (await cloudflareApi(endpoint, { method: 'POST', body: { sql, params } }))[0].results; }
const [administrator] = await query("SELECT id FROM users WHERE role = 'administrator' ORDER BY created_at LIMIT 1");
if (!administrator) throw new Error('Migrated administrator unavailable.');
// A short-lived test session avoids exhausting the login limiter during upload
// diagnostics; the password login and cookie flags are verified independently.
const token = crypto.randomBytes(32).toString('base64url');
const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
const now = new Date();
await query('INSERT INTO sessions (token_hash,user_id,expires_at,created_at) VALUES (?,?,?,?)', [tokenHash, administrator.id, new Date(now.getTime() + 300000).toISOString(), now.toISOString()]);
const keys = [];
const checks = [];
try {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS1sAAAAASUVORK5CYII=', 'base64');
  for (const bytes of [png, Buffer.concat([png, Buffer.alloc(5 * 1024 * 1024 - png.length)])]) {
    const form = new FormData(); form.set('file', new Blob([bytes], { type: 'image/png' }), 'integration-verification.png');
    const response = await fetch(`${origin}/api/admin/upload`, { method: 'POST', headers: { Origin: origin, Cookie: `ruang_session=${token}` }, body: form, signal: AbortSignal.timeout(60000) });
    console.log(JSON.stringify({ environment: target, uploadBytes: bytes.length, uploadStatus: response.status, upstreamFailure: response.headers.get('x-upstream-failure') }));
    if (response.status !== 201) throw new Error('Upload runtime verification failed.');
    const { url } = await response.json(); if (!/^\/uploads\/[a-f0-9-]+\.png$/.test(url)) throw new Error('Unexpected upload path.'); keys.push(url.slice('/uploads/'.length));
    const image = await fetch(origin + url, { signal: AbortSignal.timeout(60000) }); const received = Buffer.from(await image.arrayBuffer());
    console.log(JSON.stringify({ environment: target, expectedBytes: bytes.length, receivedBytes: received.length, status: image.status, contentType: image.headers.get('content-type'), contentEncoding: image.headers.get('content-encoding'), upstreamFailure: image.headers.get('x-upstream-failure'), bytesEqual: received.equals(bytes) }));
    if (image.status !== 200 || !received.equals(bytes)) throw new Error('Stored upload runtime verification failed.');
    checks.push(bytes.length);
  }
  const website = await fetch(origin); if (website.status !== 200) throw new Error('Website unavailable after upload.'); await website.arrayBuffer();
} finally {
  for (const key of keys) for (const table of ['upload_chunks', 'upload_objects']) await query(`DELETE FROM ${table} WHERE object_key = ?`, [key]);
  await query('DELETE FROM sessions WHERE token_hash = ?', [tokenHash]);
}
fs.writeFileSync(new URL(`../.tmp/upload-runtime-${target}.json`, import.meta.url), JSON.stringify({ verifiedAt: new Date().toISOString(), environment: target, checks, temporarySessionAndFilesRemoved: true }, null, 2));
if (target === 'production') {
  const reportFile = new URL('../.tmp/production-verification.json', import.meta.url);
  const report = JSON.parse(fs.readFileSync(reportFile, 'utf8'));
  const name = 'production upload round-trip and cleanup';
  if (!report.checks.includes(name)) report.checks.push(name);
  report.uploadVerifiedAt = new Date().toISOString(); fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));
}
console.log(JSON.stringify({ uploadRuntimeVerified: true, target, maximumBytes: checks.at(-1), temporarySessionAndFilesRemoved: true }));
