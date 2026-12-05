import { test, expect, type Page } from '@playwright/test';
import { createCloudService } from '../../packages/cloud/src/index';
import { createPgCloudStore } from '../cloud/helpers/pg-cloud-store';
import { ids, mockSupabase, usernames } from './harness';

async function login(page: Page, index: number, code?: string) {
  await page.goto(code ? `/?room=${code}` : '/');
  await page.getByLabel('Username', { exact: true }).fill(usernames[index]);
  await page.getByLabel('Password', { exact: true }).fill('warga-bersama-2026');
  await page.getByRole('button', { name: 'Masuk & mulai main', exact: true }).click();
  await expect(page.getByTestId('account-name')).toBeVisible();
}

test('solo entry offers a two-player room with one computer opponent', async ({ context, page }) => {
  await mockSupabase(context);
  await login(page, 0);
  await expect(page.getByRole('button', { name: 'Main dengan 1 komputer', exact: true })).toBeVisible();
});

test('solo game advances computer turns through the actual SQL store without computer auth accounts', async ({ context, page }) => {
  test.setTimeout(150_000);
  const backend = await createPgCloudStore();
  let now = Date.now();
  const service = createCloudService(backend.store, { now: () => now, rng: () => .3 });
  try {
    await mockSupabase(context, (actor, command) => { now += 1_100; return service.execute(actor, command); });
    await login(page, 0);
    await page.getByRole('button', { name: 'Main dengan 1 komputer', exact: true }).click();
    await expect(page.getByTestId('room-code')).toBeVisible();
    const code = (await page.getByTestId('room-code').textContent())!;
    await expect(page.locator('.lobby-players .computer-badge')).toHaveCount(1);
    const room = (await backend.store.loadRoom(code))!;
    const bot = room.players.find(p => p.isBot)!;
    await page.locator('#first-player').selectOption(bot.id);
    await page.getByRole('button', { name: 'Siap main', exact: true }).click();
    await page.getByRole('button', { name: 'Mulai permainan', exact: true }).click();
    await expect(page.getByTestId('turn-panel')).toBeVisible();
    await expect.poll(async () => (await backend.store.loadRoom(code))!.game!.version, { timeout: 45000 }).toBeGreaterThanOrEqual(2);
    await expect.poll(async () => (await backend.store.loadRoom(code))!.game!.decision.playerId, { timeout: 60000 }).toBe(ids[0]);
    const counts = await backend.db.query<{ members: number; views: number }>('select (select count(*)::int from wni_private.members) as members, (select count(*)::int from public.wni_room_views) as views');
    expect(counts.rows[0]).toEqual({ members: 1, views: 1 });
    await page.screenshot({ path: '.tmp/solo-computers.png', fullPage: true });
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Keluar ruang', exact: true }).click();
    await page.getByRole('button', { name: 'Ya, keluar', exact: true }).click();
    await expect(page.getByTestId('account-name')).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Pertandingan tidak valid.' })).toHaveCount(0);
    expect((await backend.store.loadRoom(code))!.game).toBeNull();
    expect(await backend.store.findRoom(ids[0])).toBeNull();
  } finally { await backend.close(); }
});

test('two friends can add and remove a computer before starting a mixed match', async ({ browser }) => {
  test.setTimeout(150_000);
  const backend = await createPgCloudStore();
  let now = Date.now();
  const service = createCloudService(backend.store, { now: () => now, rng: () => .3 });
  const contexts = await Promise.all([0, 1].map(() => browser.newContext()));
  try {
    for (const context of contexts) await mockSupabase(context, (actor, command) => { now += 1_100; return service.execute(actor, command); });
    const [host, guest] = await Promise.all(contexts.map(c => c.newPage()));
    await guest.setViewportSize({ width: 390, height: 844 });
    await login(host, 0);
    await host.getByRole('button', { name: 'Buat ruang privat', exact: true }).click();
    await expect(host.getByTestId('room-code')).toBeVisible();
    const code = (await host.getByTestId('room-code').textContent())!;
    await login(guest, 1, code);
    await guest.getByRole('button', { name: 'Gabung permainan', exact: true }).click();
    await expect(guest.getByTestId('room-code')).toHaveText(code);
    await host.getByRole('button', { name: 'Tambah komputer', exact: true }).click();
    await expect(host.locator('.lobby-players .computer-badge')).toHaveCount(1);
    await expect(guest.locator('.lobby-players .computer-badge')).toHaveCount(1);
    await expect(guest.getByRole('button', { name: 'Tambah komputer', exact: true })).toHaveCount(0);
    await host.getByRole('button', { name: /^Hapus komputer / }).click();
    await expect(host.locator('.lobby-players .computer-badge')).toHaveCount(0);
    await host.getByRole('button', { name: 'Tambah komputer', exact: true }).click();
    await expect(host.locator('.lobby-players .computer-badge')).toHaveCount(1);
    const bot = (await backend.store.loadRoom(code))!.players.find(p => p.isBot)!;
    await host.locator('#first-player').selectOption(bot.id);
    for (const page of [host, guest]) await page.getByRole('button', { name: 'Siap main', exact: true }).click();
    await host.getByRole('button', { name: 'Mulai permainan', exact: true }).click();
    await expect(guest.getByTestId('turn-panel')).toBeVisible();
    await expect.poll(async () => (await backend.store.loadRoom(code))!.game!.version, { timeout: 45000 }).toBeGreaterThanOrEqual(2);
    expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const counts = await backend.db.query<{ members: number; views: number }>('select (select count(*)::int from wni_private.members) as members, (select count(*)::int from public.wni_room_views) as views');
    expect(counts.rows[0]).toEqual({ members: 2, views: 2 });
    await guest.screenshot({ path: '.tmp/mixed-computer-phone.png', fullPage: true });
  } finally { await Promise.all(contexts.map(c => c.close())); await backend.close(); }
});

test('expanded library exposes exact deck sizes and the adverse/positive split on a phone', async ({ context, page }) => {
  await mockSupabase(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Kartu kehidupan', exact: true }).click();
  await expect(page.locator('.library-card')).toHaveCount(290);
  await page.getByRole('button', { name: /^Takdir\s*145$/ }).click();
  await expect(page.locator('.library-card')).toHaveCount(145);
  await page.getByLabel('Nuansa kartu').selectOption('negative');
  await expect(page.locator('.library-card')).toHaveCount(58);
  await page.getByLabel('Nuansa kartu').selectOption('positive');
  await expect(page.locator('.library-card')).toHaveCount(87);
  await page.getByRole('button', { name: /^Musibah\s*145$/ }).click();
  await expect(page.locator('.library-card')).toHaveCount(0);
  await page.getByLabel('Nuansa kartu').selectOption('negative');
  await expect(page.locator('.library-card')).toHaveCount(145);
  await page.locator('.library-card').filter({ has: page.getByRole('heading', { name: 'Logo Resmi, Tawaran Palsu', exact: true }) }).click();
  await expect(page.getByRole('dialog')).toContainText('Konteks berita');
  expect(await page.getByRole('dialog').getByRole('link').count()).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: '.tmp/news-card-phone.png' });
});

test('program and karhutla cards expose positive/negative stories and their specific official sources', async ({ context, page }) => {
  await mockSupabase(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Kartu kehidupan', exact: true }).click();
  const search = page.getByRole('searchbox', { name: 'Cari kartu', exact: true });
  for (const [query, count, title, source] of [
    ['KOPDES', 12, 'KOPDES: Peluncuran Nasional', 'https://kop.go.id/read/presiden-prabowo-resmikan-kopdes-kel-merah-putih-momentum-kembalikan-sistem-ekonomi-ke-pasal-33-uud-45'],
    ['MBG', 10, 'MBG: Petani dalam Rantai Pasok', 'https://www.bgn.go.id/news/berita/program-mbg-libatkan-rantai-pasok-pangan-lokal'],
    ['Sekolah Rakyat', 4, 'Sekolah Rakyat: Rencana Kendal', 'https://sekolahrakyat.kemensos.go.id/berita/Sekolah-Rakyat-di-Kendal-Mampu-Tampung-1.000-Siswa'],
    ['Karhutla', 10, 'Karhutla: Pemetaan Wilayah Rentan', 'https://www.bmkg.go.id/berita/utama/bmkg-perlu-kewaspadaan-ekstra-omc-tak-efektif-saat-awan-tak-terbentuk-patroli-dan-penjagaan-harus-ditingkatkan'],
  ] as const) {
    await search.fill(query);
    await expect(page.locator('.library-card')).toHaveCount(count);
    await expect(page.locator('.sentiment-negative').first()).toBeVisible();
    await page.getByLabel('Nuansa kartu').selectOption('positive');
    await expect(page.locator('.library-card').first()).toBeVisible();
    await page.locator('.library-card').filter({ has: page.getByRole('heading', { name: title, exact: true }) }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(dialog.locator(`a[href="${source}"]`)).toHaveCount(1);
    await expect(dialog).toContainText('Konteks berita');
    await expect(dialog.getByTestId('card-news-context')).not.toContainText('Efek permainan:');
    await expect(dialog.getByRole('button', { name: 'Tutup', exact: true })).toBeInViewport({ ratio: 1 });
    await dialog.getByRole('button', { name: 'Tutup', exact: true }).click();
    await page.getByLabel('Nuansa kartu').selectOption('all');
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('viral-themed cards are searchable and expose the source supporting their story', async ({ context, page }) => {
  await mockSupabase(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Kartu kehidupan', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Cari kartu', exact: true }).fill('Coretax');
  await expect(page.locator('.library-card')).toHaveCount(2);
  await page.locator('.library-card').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Coretax');
  await expect(dialog.locator('a[href*="pajak.go.id"]')).toHaveCount(1);
  await expect(dialog.locator('.effect-list').first()).toBeVisible();
  await dialog.getByRole('button', { name: 'Tutup', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Cari kartu', exact: true }).fill('One Piece');
  await expect(page.locator('.library-card')).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('movement card details explain toll costs and whether a landing takes effect', async ({ context, page }) => {
  await mockSupabase(context);
  await page.goto('/');
  await page.getByRole('button', { name: 'Kartu kehidupan', exact: true }).click();
  const search = page.getByRole('searchbox', { name: 'Cari kartu', exact: true });
  await search.fill('Macet Total');
  await page.locator('.library-card').click();
  const detail = page.getByRole('dialog');
  await expect(detail.locator('.effect-list').first()).toContainText('gerbang tol berikutnya searah jarum jam');
  await expect(detail.locator('.effect-list').first()).toContainText('Rp500.000');
  await expect(detail.locator('.effect-list').first()).toContainText('satu gerbang lagi');
  await expect(detail).not.toContainText('nearest_toll');
  await detail.getByRole('button', { name: 'Tutup', exact: true }).click();
  await search.fill('Pelayanan Pindah Alamat');
  await page.locator('.library-card').click();
  await expect(detail.locator('.effect-list').first()).toContainText('Efek petak tujuan tidak dijalankan');
  await expect(detail.locator('.effect-list').first()).toContainText('tanpa gaji');
});
