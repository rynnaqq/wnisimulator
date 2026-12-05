import fs from 'node:fs';
import crypto from 'node:crypto';
import { cloudflareApi, readCloudState } from './cloudflare-client.mjs';

const state = readCloudState();
const origin = new URL(state.previewPagesUrl).origin;
if (!origin.endsWith(`.${state.subdomain}`)) throw new Error('Only this project preview is allowed.');
const variables = {};
for (const line of fs.readFileSync(new URL('../../Website/.env.local', import.meta.url), 'utf8').split(/\r?\n/)) {
  const match = line.match(/^([A-Z_]+)=(.*)$/);
  if (match) variables[match[1]] = match[2].replace(/^(["'])(.*)\1$/, '$2');
}
const beta = JSON.parse(fs.readFileSync(new URL('../.tmp/integration-secrets.json', import.meta.url), 'utf8'));
const checks = [];
const reportFile = new URL('../.tmp/preview-verification.json', import.meta.url);
const prior = process.argv.includes('--resume') && fs.existsSync(reportFile) ? JSON.parse(fs.readFileSync(reportFile, 'utf8')) : null;
if (prior && (!prior.temporaryRecordsCleaned || !new URL(prior.origin).hostname.endsWith(`.${state.subdomain}`))) throw new Error('The previous verification report is not reusable.');
const generated = { projects: [], users: [], uploads: [], leads: [] };
let adminCookie = '';
let editorCookie = '';
function ensure(condition, label) { if (!condition) throw new Error(label); }
function status(response, expected, label) { ensure(response.status === expected, `${label}: HTTP ${response.status}, expected ${expected}`); }
async function request(path, { method = 'GET', body, cookie = '', foreign = false, headers = {} } = {}) {
  return fetch(`${origin}${path}`, {
    method, redirect: 'manual', signal: AbortSignal.timeout(90_000),
    headers: { ...(method !== 'GET' ? { Origin: foreign ? 'https://example.invalid' : origin } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(body !== undefined && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
  });
}
async function check(name, work) {
  const reused = prior?.checks.includes(name) && !['public routes and private admin', 'admin login and secure session'].includes(name);
  if (!reused) await work();
  checks.push(name); console.log(JSON.stringify({ check: name, passed: true, ...(reused ? { previouslyVerified: true } : {}) }));
}
async function query(sql, params) {
  return cloudflareApi(`/accounts/${state.accountId}/d1/database/${state.preview.databaseId}/query`, { method: 'POST', body: { sql, params } });
}
try {
  await check('public routes and private admin', async () => {
    for (const route of ['/', '/?lang=en', '/kontak', '/karya', '/kebijakan-privasi', '/admin']) {
      const response = await request(route); status(response, 200, route);
      ensure(!(await response.text()).includes('Application error: a server-side exception'), 'Public rendering failed');
      ensure(response.headers.get('x-robots-tag')?.includes('noindex'), 'Preview must be noindex');
    }
    status(await request('/api/admin/projects'), 401, 'Anonymous CMS access');
    status(await request('/api/admin/login', { method: 'POST', foreign: true, body: {} }), 403, 'Foreign login');
  });
  await check('admin login and secure session', async () => {
    ensure(variables.ADMIN_EMAIL && variables.ADMIN_PASSWORD, 'Local admin credentials unavailable');
    const response = await request('/api/admin/login', { method: 'POST', body: { email: variables.ADMIN_EMAIL, password: variables.ADMIN_PASSWORD } });
    status(response, 200, 'Admin login');
    const cookie = response.headers.get('set-cookie') || '';
    ensure(/HttpOnly/i.test(cookie) && /Secure/i.test(cookie) && /SameSite=strict/i.test(cookie), 'Admin cookie flags');
    adminCookie = cookie.split(';')[0];
    status(await request('/admin', { cookie: adminCookie }), 200, 'Authenticated CMS');
    status(await request('/api/admin/users', { cookie: adminCookie }), 200, 'Users management');
  });
  await check('draft create edit preview publish and archive', async () => {
    const response = await request('/api/admin/projects', { cookie: adminCookie }); status(response, 200, 'Project list');
    const { projects } = await response.json(); ensure(projects.length >= 8, 'Migrated projects missing');
    const id = crypto.randomUUID(); generated.projects.push(id);
    const project = { ...projects[0], id, slug: `integration-check-${id}`, status: 'draft', title: { id: 'Pemeriksaan integrasi', en: 'Integration check' } };
    status(await request('/api/admin/projects', { method: 'POST', cookie: adminCookie, body: { project } }), 201, 'Create draft');
    status(await request(`/karya/${project.slug}`), 404, 'Draft hidden');
    status(await request(`/karya/${project.slug}?preview=1`, { cookie: adminCookie }), 200, 'Draft preview');
    project.status = 'published';
    status(await request(`/api/admin/projects/${id}`, { method: 'PUT', cookie: adminCookie, body: { project } }), 200, 'Publish');
    status(await request(`/karya/${project.slug}`), 200, 'Published project');
    status(await request(`/api/admin/projects/${id}`, { method: 'DELETE', cookie: adminCookie }), 200, 'Archive');
    status(await request(`/karya/${project.slug}`), 404, 'Archive hidden');
  });
  await check('settings and editor role boundaries', async () => {
    const response = await request('/api/admin/settings', { cookie: adminCookie }); status(response, 200, 'Get settings');
    const { settings } = await response.json();
    status(await request('/api/admin/settings', { method: 'PUT', cookie: adminCookie, body: { settings } }), 200, 'Save settings');
    const id = crypto.randomUUID(); const email = `integration-${id}@example.invalid`; const password = crypto.randomBytes(32).toString('base64url');
    const created = await request('/api/admin/users', { method: 'POST', cookie: adminCookie, body: { email, password, role: 'editor' } });
    status(created, 201, 'Create editor'); generated.users.push((await created.json()).user.id);
    const login = await request('/api/admin/login', { method: 'POST', body: { email, password } }); status(login, 200, 'Editor login');
    editorCookie = (login.headers.get('set-cookie') || '').split(';')[0];
    status(await request('/api/admin/projects', { cookie: editorCookie }), 200, 'Editor projects');
    status(await request('/api/admin/settings', { method: 'PUT', cookie: editorCookie, body: { settings } }), 403, 'Editor settings forbidden');
    status(await request('/api/admin/leads', { cookie: editorCookie }), 403, 'Editor leads forbidden');
    status(await request('/api/admin/users', { cookie: editorCookie }), 403, 'Editor users forbidden');
  });
  await check('Turnstile brief persistence idempotency and lead workflow', async () => {
    const payload = { name: 'Integration verification', email: 'integration@example.invalid', services: ['website'], message: 'Automated integration verification for the private preview environment.', consent: true, submissionId: `integration-${crypto.randomUUID()}`, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' };
    status(await request('/api/brief', { method: 'POST', foreign: true, body: payload }), 403, 'Foreign brief');
    status(await request('/api/brief', { method: 'POST', body: { ...payload, turnstileToken: '' } }), 400, 'Missing Turnstile token');
    const response = await request('/api/brief', { method: 'POST', body: payload }); status(response, 200, 'Save brief');
    const saved = await response.json(); ensure(saved.ok && saved.id, 'Brief reference missing'); generated.leads.push(saved.id);
    ensure(saved.notificationStatus === 'pending', 'Unconfigured email must remain pending');
    const duplicate = await request('/api/brief', { method: 'POST', body: payload }); status(duplicate, 200, 'Duplicate brief');
    ensure((await duplicate.json()).id === saved.id, 'Brief idempotency failed');
    const leadsResponse = await request('/api/admin/leads', { cookie: adminCookie }); status(leadsResponse, 200, 'Lead inbox');
    ensure((await leadsResponse.json()).leads.filter(lead => lead.id === saved.id).length === 1, 'Lead inbox persistence');
    status(await request(`/api/admin/leads/${saved.id}`, { method: 'PATCH', cookie: adminCookie, body: { status: 'contacted' } }), 200, 'Lead status');
    status(await request(`/api/admin/leads/${saved.id}`, { method: 'DELETE', cookie: adminCookie }), 200, 'Lead removal');
  });
  await check('durable upload including maximum size', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS1sAAAAASUVORK5CYII=', 'base64');
    for (const bytes of [png, Buffer.concat([png, Buffer.alloc(5 * 1024 * 1024 - png.length)])]) {
      const form = new FormData(); form.set('file', new Blob([bytes], { type: 'image/png' }), 'integration.png');
      const response = await request('/api/admin/upload', { method: 'POST', cookie: adminCookie, body: form }); status(response, 201, 'Image upload');
      const { url } = await response.json(); ensure(/^\/uploads\/[a-f0-9-]+\.png$/.test(url), 'Upload path'); generated.uploads.push(url.slice('/uploads/'.length));
      const fetched = await request(url); status(fetched, 200, 'Stored image');
      ensure(Buffer.from(await fetched.arrayBuffer()).equals(bytes), 'Uploaded bytes differ');
      console.log(JSON.stringify({ uploadedBytesVerified: bytes.length }));
    }
    const invalid = new FormData(); invalid.set('file', new Blob(['<svg/>'], { type: 'image/svg+xml' }), 'invalid.svg');
    status(await request('/api/admin/upload', { method: 'POST', cookie: adminCookie, body: invalid }), 415, 'Unsafe upload');
    status(await request('/?story=1'), 200, 'Website after maximum upload');
  });
  await check('beta server validation session tamper and protected assets', async () => {
    status(await request('/game/', { headers: { Accept: 'text/html' } }), 302, 'Unauthenticated game');
    status(await request('/game/assets/private.js'), 401, 'Unauthenticated asset');
    status(await request('/api/beta/access', { method: 'POST', foreign: true, body: { code: 'INVALID-CHECK' } }), 403, 'Foreign beta request');
    status(await request('/api/beta/access', { method: 'POST', body: { code: 'INVALID-CHECK' } }), 401, 'Wrong beta code');
    const code = beta.betaAccessCode || beta.BETA_ACCESS_CODE || beta.accessCode;
    ensure(typeof code === 'string', 'Private beta code unavailable');
    const response = await request('/api/beta/access', { method: 'POST', body: { code } }); status(response, 200, 'Beta access');
    const header = response.headers.get('set-cookie') || ''; ensure(/HttpOnly/i.test(header) && /Secure/i.test(header) && /SameSite=Lax/i.test(header), 'Beta cookie flags');
    const cookie = header.split(';')[0]; const game = await request('/game/', { cookie }); status(game, 200, 'Authorized game');
    ensure(game.headers.get('cache-control')?.includes('no-store'), 'Game cache must be private');
    const html = await game.text(); const asset = html.match(/(?:src|href)="(\/game\/assets\/[^"?#]+\.js)"/)?.[1]; ensure(asset, 'Integrated game entry');
    status(await request(asset, { cookie }), 200, 'Authorized game JavaScript');
    status(await request(asset), 401, 'Game JavaScript remains protected');
    status(await request(asset, { cookie: `${cookie}corrupt` }), 401, 'Tampered cookie');
  });
} finally {
  if (adminCookie) await request('/api/admin/logout', { method: 'POST', cookie: adminCookie }).catch(() => {});
  if (editorCookie) await request('/api/admin/logout', { method: 'POST', cookie: editorCookie }).catch(() => {});
  for (const id of generated.projects) await query('DELETE FROM projects WHERE id = ? AND slug LIKE ?', [id, 'integration-check-%']);
  for (const id of generated.users) await query('DELETE FROM users WHERE id = ? AND email LIKE ?', [id, 'integration-%@example.invalid']);
  for (const id of generated.leads) await query('DELETE FROM leads WHERE id = ? AND submission_id LIKE ?', [id, 'integration-%']);
  for (const key of generated.uploads) {
    await query('DELETE FROM upload_chunks WHERE object_key = ?', [key]);
    await query('DELETE FROM upload_objects WHERE object_key = ?', [key]);
  }
  fs.writeFileSync(reportFile, JSON.stringify({ origin, completedAt: new Date().toISOString(), checks, temporaryRecordsCleaned: true }, null, 2));
}
console.log(JSON.stringify({ previewVerified: true, groups: checks.length, temporaryRecordsCleaned: true }));
