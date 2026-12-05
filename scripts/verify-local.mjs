import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { chromium, expect } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const website = path.resolve(root, '../Website');
const origin = process.env.LOCAL_TEST_ORIGIN || 'http://127.0.0.1:8788';
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw new Error('Local verification requires a loopback origin.');
const readEnv = file => fs.existsSync(file) ? parseEnv(fs.readFileSync(file, 'utf8')) : {};
const websiteEnv = readEnv(path.join(website, '.env.local'));
const privateEnv = readEnv(path.join(root, '.dev.vars'));
const legacyPath = path.join(root, '.tmp/integration-secrets.json');
const legacy = fs.existsSync(legacyPath) ? JSON.parse(fs.readFileSync(legacyPath, 'utf8')) : {};
const code = process.env.BETA_ACCESS_CODE || privateEnv.BETA_ACCESS_CODE || legacy.BETA_ACCESS_CODE;
const databasePath = path.join(root, '.data/integration/website.sqlite');
if (!fs.existsSync(databasePath)) throw new Error('Start dev:integrated before local verification.');
const checks = [];
const reportFile = path.join(root, '.tmp/local-verification.json');
const prior = process.argv.includes('--resume') && fs.existsSync(reportFile) ? JSON.parse(fs.readFileSync(reportFile, 'utf8')) : null;
if (prior && (prior.origin !== origin || !prior.temporaryWebsiteRecordsCleaned)) throw new Error('The previous local report is not reusable.');
const generated = { projects: [], users: [], leads: [], uploads: [] };
const output = path.join(root, '.tmp/local-browser');
fs.mkdirSync(output, { recursive: true });
let adminCookie = '';
let editorCookie = '';
let browser;
let currentCheck = 'configuration';
let completed = false;
const privateValues = [code, ...Object.values(websiteEnv), ...Object.values(privateEnv)].filter(value => typeof value === 'string' && value.length >= 8);
const ensure = (condition, label) => { if (!condition) throw new Error(label); };
const status = (response, expected, label) => ensure(response.status === expected, `${label}: HTTP ${response.status}`);
async function request(route, { method = 'GET', body, cookie = '', foreign = false, headers = {} } = {}) {
  return fetch(`${origin}${route}`, {
    method, redirect: 'manual', signal: AbortSignal.timeout(90000),
    headers: { ...(method !== 'GET' ? { Origin: foreign ? 'https://example.invalid' : origin } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(body !== undefined && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
  });
}
async function check(name, work) {
  currentCheck = name;
  if (prior?.checks.includes(name)) {
    checks.push(name);
    console.log(JSON.stringify({ check: name, passed: true, previouslyVerified: true }));
    return;
  }
  await work();
  checks.push(name);
  console.log(JSON.stringify({ check: name, passed: true }));
}

try {
  ensure(code && websiteEnv.ADMIN_EMAIL && websiteEnv.ADMIN_PASSWORD, 'Private local configuration unavailable');
  await check('website routes and admin protection', async () => {
    for (const route of ['/', '/?lang=en', '/kontak', '/karya', '/kebijakan-privasi', '/admin']) {
      const response = await request(route);
      status(response, 200, route);
      ensure(!(await response.text()).includes('Application error: a server-side exception'), 'Website render failed');
    }
    status(await request('/api/admin/projects'), 401, 'Anonymous admin');
    status(await request('/api/admin/login', { method: 'POST', foreign: true, body: {} }), 403, 'Foreign login');
  });
  await check('admin CMS and editor permissions', async () => {
    const login = await request('/api/admin/login', { method: 'POST', body: { email: websiteEnv.ADMIN_EMAIL, password: websiteEnv.ADMIN_PASSWORD } });
    status(login, 200, 'Admin login');
    ensure(/HttpOnly/i.test(login.headers.get('set-cookie') ?? ''), 'Admin cookie');
    adminCookie = login.headers.get('set-cookie').split(';')[0];
    const list = await request('/api/admin/projects', { cookie: adminCookie });
    status(list, 200, 'Project list');
    const { projects } = await list.json();
    ensure(projects.length >= 8, 'Original projects missing');
    const id = crypto.randomUUID();
    generated.projects.push(id);
    const project = { ...projects[0], id, slug: `local-check-${id}`, status: 'draft', title: { id: 'Pemeriksaan lokal', en: 'Local verification' } };
    status(await request('/api/admin/projects', { method: 'POST', cookie: adminCookie, body: { project } }), 201, 'Create draft');
    status(await request(`/karya/${project.slug}`), 404, 'Draft hidden');
    status(await request(`/karya/${project.slug}?preview=1`, { cookie: adminCookie }), 200, 'Draft preview');
    project.status = 'published';
    status(await request(`/api/admin/projects/${id}`, { method: 'PUT', cookie: adminCookie, body: { project } }), 200, 'Publish');
    status(await request(`/karya/${project.slug}`), 200, 'Public project');
    status(await request(`/api/admin/projects/${id}`, { method: 'DELETE', cookie: adminCookie }), 200, 'Archive');
    const settingsResponse = await request('/api/admin/settings', { cookie: adminCookie });
    status(settingsResponse, 200, 'Settings');
    const { settings } = await settingsResponse.json();
    status(await request('/api/admin/settings', { method: 'PUT', cookie: adminCookie, body: { settings } }), 200, 'Save settings');
    const email = `local-check-${crypto.randomUUID()}@example.invalid`;
    const password = crypto.randomBytes(32).toString('base64url');
    privateValues.push(password);
    const editor = await request('/api/admin/users', { method: 'POST', cookie: adminCookie, body: { email, password, role: 'editor' } });
    status(editor, 201, 'Create editor');
    generated.users.push((await editor.json()).user.id);
    const editorLogin = await request('/api/admin/login', { method: 'POST', body: { email, password } });
    status(editorLogin, 200, 'Editor login');
    editorCookie = editorLogin.headers.get('set-cookie').split(';')[0];
    status(await request('/api/admin/projects', { cookie: editorCookie }), 200, 'Editor projects');
    status(await request('/api/admin/settings', { method: 'PUT', cookie: editorCookie, body: { settings } }), 403, 'Editor settings forbidden');
    status(await request('/api/admin/leads', { cookie: editorCookie }), 403, 'Editor inbox forbidden');
    status(await request('/api/admin/users', { cookie: editorCookie }), 403, 'Editor users forbidden');
  });
  await check('local brief persistence and idempotency', async () => {
    const payload = { name: 'Local integration verification', email: 'local-check@example.invalid', services: ['website'], message: 'Pemeriksaan integrasi localhost dengan penyimpanan brief yang tetap berfungsi.', consent: true, submissionId: `local-check-${crypto.randomUUID()}` };
    status(await request('/api/brief', { method: 'POST', foreign: true, body: payload }), 403, 'Foreign brief');
    const created = await request('/api/brief', { method: 'POST', body: payload });
    status(created, 200, 'Create brief');
    const saved = await created.json();
    generated.leads.push(saved.id);
    ensure(saved.id && saved.notificationStatus === 'pending', 'Local brief notification');
    const duplicate = await request('/api/brief', { method: 'POST', body: payload });
    status(duplicate, 200, 'Duplicate brief');
    ensure((await duplicate.json()).id === saved.id, 'Brief idempotency');
    const leads = await request('/api/admin/leads', { cookie: adminCookie });
    status(leads, 200, 'Inbox');
    ensure((await leads.json()).leads.filter(lead => lead.id === saved.id).length === 1, 'Inbox persistence');
    status(await request(`/api/admin/leads/${saved.id}`, { method: 'PATCH', cookie: adminCookie, body: { status: 'contacted' } }), 200, 'Lead status');
    status(await request(`/api/admin/leads/${saved.id}`, { method: 'DELETE', cookie: adminCookie }), 200, 'Lead deletion');
  });
  await check('local upload at the five MiB limit', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS1sAAAAASUVORK5CYII=', 'base64');
    for (const bytes of [png, Buffer.concat([png, Buffer.alloc(5 * 1024 * 1024 - png.length)])]) {
      const form = new FormData(); form.set('file', new Blob([bytes], { type: 'image/png' }), 'local-check.png');
      const uploaded = await request('/api/admin/upload', { method: 'POST', body: form, cookie: adminCookie });
      status(uploaded, 201, 'Upload');
      const { url } = await uploaded.json();
      ensure(/^\/uploads\/[a-f0-9-]+\.png$/.test(url), 'Upload path');
      generated.uploads.push(url.slice('/uploads/'.length));
      const downloaded = await request(url);
      status(downloaded, 200, 'Download');
      ensure(Buffer.from(await downloaded.arrayBuffer()).equals(bytes), 'Upload bytes differ');
    }
  });
  await check('beta gate and private paths', async () => {
    status(await request('/game/', { headers: { Accept: 'text/html' } }), 302, 'Direct game entry');
    status(await request('/game/assets/private.js'), 401, 'Anonymous asset');
    status(await request('/socket.io/?EIO=4&transport=polling'), 401, 'Anonymous socket');
    status(await request('/api/beta/access', { method: 'POST', body: { code: 'WRONG-LOCAL-CHECK' } }), 401, 'Wrong beta code');
    status(await request('/api/beta/access', { method: 'POST', foreign: true, body: { code: 'WRONG-LOCAL-CHECK' } }), 403, 'Foreign beta request');
    for (const route of ['/.env.local', '/.dev.vars', '/.tmp/integration-secrets.json', '/.data/integration/website.sqlite', '/game/source.ts']) {
      const response = await request(route);
      ensure([401, 404].includes(response.status), 'Private path exposure');
    }
  });
  await check('browser beta entry and multiplayer reconnect', async () => {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
    context.setDefaultTimeout(20000);
    await context.addInitScript(() => {
      localStorage.setItem('ruang:consent', 'declined');
      localStorage.setItem('ruang:intro', String(Date.now()));
      localStorage.setItem('ruang:intro-version', '4-continuous-update');
    });
    const page = await context.newPage();
    const browserErrors = [];
    page.on('pageerror', () => browserErrors.push(true));
    let socketConnected = false;
    page.on('websocket', socket => {
      if (socket.url().includes('/socket.io/')) socket.on('framereceived', () => { socketConnected = true; });
    });
    await page.goto(`${origin}/?play=1`);
    await expect(page.getByRole('dialog', { name: 'Coba WNI Simulator.' })).toBeVisible({ timeout: 45000 });
    await page.screenshot({ path: path.join(output, 'beta-dialog.png') });
    await page.getByLabel('Kode akses', { exact: true }).fill(code);
    await page.getByRole('button', { name: 'Buka game', exact: true }).click();
    await page.waitForURL(`${origin}/game/`, { timeout: 45000 });
    await expect(page.getByTestId('nickname')).toBeVisible({ timeout: 20000 });
    const cookies = await context.cookies();
    ensure(cookies.some(cookie => cookie.name === 'beta_session' && cookie.httpOnly && cookie.sameSite === 'Lax'), 'Beta browser cookie');
    await page.getByTestId('nickname').fill('Lokal Satu');
    await page.getByRole('button', { name: 'Buat ruang privat', exact: true }).click();
    await expect(page.getByTestId('room-code')).toBeVisible();
    const room = await page.getByTestId('room-code').textContent();
    const second = await browser.newContext();
    second.setDefaultTimeout(20000);
    const access = await second.request.post(`${origin}/api/beta/access`, { headers: { Origin: origin }, data: { code } });
    ensure(access.status() === 200, 'Second player beta access');
    const friend = await second.newPage();
    friend.on('pageerror', () => browserErrors.push(true));
    await friend.goto(`${origin}/game/?room=${encodeURIComponent(room)}`);
    await friend.getByTestId('nickname').fill('Lokal Dua');
    await friend.getByRole('button', { name: 'Gabung permainan', exact: true }).click();
    await expect(friend.getByTestId('room-code')).toHaveText(room);
    await page.getByRole('button', { name: 'Tambah komputer', exact: true }).click();
    await expect(page.locator('.lobby-players .player-row')).toHaveCount(3);
    await page.getByRole('button', { name: 'Siap main', exact: true }).click();
    await friend.getByRole('button', { name: 'Siap main', exact: true }).click();
    await page.getByRole('button', { name: 'Mulai permainan', exact: true }).click();
    await expect(page.getByTestId('turn-panel')).toBeVisible();
    await expect(friend.getByTestId('turn-panel')).toBeVisible();
    await page.locator('[data-action="roll"]').click();
    await expect(page.getByTestId('dice-confirm')).toBeVisible();
    const dice = await page.locator('.center-live .die').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')));
    await expect.poll(() => friend.locator('.center-live .die').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')))).toEqual(dice);
    await page.reload();
    await expect(page.getByTestId('dice-confirm')).toBeVisible();
    await expect(page.getByTestId('room-code')).toHaveText(room);
    ensure(socketConnected, 'WebSocket transport not observed');
    await page.screenshot({ path: path.join(output, 'multiplayer.png') });
    currentCheck = 'browser: dismiss dice overlay';
    await page.getByRole('button', { name: 'Kembali ke papan', exact: true }).click();
    currentCheck = 'browser: close test room';
    await page.getByRole('button', { name: 'Akhiri meja', exact: true }).click();
    await page.getByRole('button', { name: 'Ya, akhiri meja', exact: true }).click();
    await expect(friend.getByRole('heading', { name: 'Pertandingan tidak valid.' })).toBeVisible();
    ensure(browserErrors.length === 0, 'Browser runtime errors during local beta and multiplayer flow');
  });
  await check('public build credential scan', async () => {
    const secrets = [...Object.entries({ ...websiteEnv, ...privateEnv }).filter(([key, value]) => /PASSWORD|SECRET|TOKEN|PRIVATE_KEY|SERVICE_ROLE/.test(key) && value.length >= 8).map(([, value]) => value), code];
    const scan = bytes => { for (const secret of secrets) ensure(!bytes.includes(Buffer.from(secret)), 'Private value in public response'); };
    const home = await request('/');
    const html = await home.text();
    scan(Buffer.from(html));
    const scripts = new Set([...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(match => match[1].replaceAll('&amp;', '&')));
    for (const src of scripts) {
      const target = new URL(src, origin);
      if (target.origin === origin) {
        const response = await fetch(target, { signal: AbortSignal.timeout(30000) });
        status(response, 200, 'Website script');
        scan(Buffer.from(await response.arrayBuffer()));
      }
    }
    function walk(directory) {
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const filename = path.join(directory, entry.name);
        if (entry.isDirectory()) walk(filename);
        else {
          ensure(!/^(?:\.env|\.dev\.vars)|\.(?:sqlite|map|ts|tsx)$/.test(entry.name), 'Private file in game build');
          scan(fs.readFileSync(filename));
        }
      }
    }
    walk(path.join(root, 'dist/local/game'));
  });
  completed = true;
} catch (error) {
  let detail = error instanceof Error ? error.message : 'Local verification failed.';
  for (const value of [...privateValues, adminCookie, editorCookie].filter(Boolean)) detail = detail.replaceAll(value, '[redacted]');
  fs.writeFileSync(path.join(root, '.tmp/local-verification-error.txt'), detail);
  console.error(JSON.stringify({ localVerified: false, failedCheck: currentCheck }));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  for (const cookie of [adminCookie, editorCookie].filter(Boolean)) await request('/api/admin/logout', { method: 'POST', cookie }).catch(() => {});
  const database = new DatabaseSync(databasePath);
  try {
    for (const id of generated.projects) database.prepare('DELETE FROM projects WHERE id = ? AND slug LIKE ?').run(id, 'local-check-%');
    for (const id of generated.users) {
      database.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
      database.prepare('DELETE FROM users WHERE id = ? AND email LIKE ?').run(id, 'local-check-%@example.invalid');
    }
    for (const id of generated.leads) if (id) database.prepare('DELETE FROM leads WHERE id = ? AND submission_id LIKE ?').run(id, 'local-check-%');
    for (const filename of generated.uploads) if (/^[a-f0-9-]+\.png$/.test(filename)) fs.rmSync(path.join(website, 'public/uploads', filename), { force: true });
  } finally { database.close(); }
  fs.writeFileSync(reportFile, JSON.stringify({ origin, completed, checkedAt: new Date().toISOString(), checks, temporaryWebsiteRecordsCleaned: true }, null, 2));
}
if (completed) {
  fs.rmSync(path.join(root, '.tmp/local-verification-error.txt'), { force: true });
  console.log(JSON.stringify({ localVerified: true, groups: checks.length, temporaryWebsiteRecordsCleaned: true }));
}
