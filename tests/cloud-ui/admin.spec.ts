import { test, expect, type Page } from '@playwright/test';
import { CARDS } from '../../packages/game/src/index';
import type { AdminDashboard, AdminCardOverride, AdminResponse, CardCopies } from '../../packages/admin/src/types';
import { ids, mockSupabase, usernames } from './harness';
import { feedbackFixture, loginFeedback } from './feedback-fixture';
import { boardPawnOffset } from '../../apps/web/src/board-motion';

async function login(page: Page) {
  await page.goto('/');
  await page.getByLabel('Username', { exact: true }).fill(usernames[0]);
  await page.getByLabel('Password', { exact: true }).fill('warga-bersama-2026');
  await page.getByRole('button', { name: 'Masuk & mulai main', exact: true }).click();
}

function adminFixture() {
  let allowed = true;
  let closed = false;
  let overrides: AdminCardOverride[] = [];
  let suspended = false;
  const mutations: string[] = [];
  const copies = (): CardCopies => Object.fromEntries(overrides.filter(entry => entry.copy).map(entry => [entry.cardId, entry.copy! ]));
  const dashboard = (): AdminDashboard => ({
    stats: { users: 2, activeRooms: closed ? 0 : 1, playingRooms: closed ? 0 : 1, suspendedUsers: Number(suspended) },
    users: ids.slice(0, 2).map((id, index) => ({ id, username: usernames[index], displayName: index ? 'Bima_62' : 'Ayu_62', createdAt: Date.now(), lastSignInAt: null, isAdmin: !index, suspended: Boolean(index && suspended) })),
    rooms: closed ? [] : [{ code: 'POP234', hostName: 'Bima_62', status: 'playing', playerCount: 3, humanCount: 2, botCount: 1, revision: 10, createdAt: Date.now(), updatedAt: Date.now() }],
    userPage: { page: 1, pageSize: 20, total: 2 }, roomPage: { page: 1, pageSize: 20, total: closed ? 0 : 1 }, cardOverrides: overrides,
  });
  return {
    mutations,
    revoke() { allowed = false; },
    async handle(actor: string, body: Record<string, any>): Promise<{ response: AdminResponse; status?: number }> {
      const access = { isAdmin: allowed && actor === ids[0], suspended: false, showAdminBadge: true };
      if (body.action === 'me') return { response: { ok: true, access, cardCopies: copies() } };
      if (!access.isAdmin) return { status: 403, response: { ok: false, code: 'FORBIDDEN' } };
      if (body.action === 'dashboard') return { response: { ok: true, dashboard: dashboard() } };
      mutations.push(body.action);
      if (body.action === 'save-card' || body.action === 'reset-card') {
        const cardOverride = { cardId: body.cardId, copy: body.action === 'save-card' ? body.copy : null, revision: body.revision + 1, updatedAt: Date.now() };
        overrides = [...overrides.filter(entry => entry.cardId !== body.cardId), cardOverride];
        return { response: { ok: true, cardOverride } };
      }
      if (body.action === 'set-suspended') suspended = body.suspended;
      if (body.action === 'close-room') closed = true;
      return { response: { ok: true } };
    },
  };
}

test('regular accounts have no admin entry or admin badge', async ({ context, page }) => {
  await mockSupabase(context);
  await login(page);
  await expect(page.getByTestId('account-name')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Admin', exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Admin terverifikasi')).toHaveCount(0);
});

test('admin can publish and restore card copy, and see it in the card library', async ({ context, page }) => {
  const fixture = adminFixture();
  await mockSupabase(context, undefined, { admin: fixture.handle });
  await login(page);
  await page.getByRole('button', { name: 'Admin', exact: true }).click();
  await expect(page.getByTestId('admin-panel')).toBeVisible();
  await page.getByTestId('admin-tab-kartu').click();
  const base = CARDS[0];
  await page.getByRole('button', { name: `Sunting kartu ${base.title}`, exact: true }).click();
  await page.getByLabel('Judul', { exact: true }).fill('Cerita Warga yang Diperbarui');
  await page.getByRole('textbox', { name: 'Cerita', exact: true }).fill('Warga saling bantu.\nAntrean hidup terasa lebih ringan.');
  await page.getByRole('combobox', { name: 'Ikon', exact: true }).selectOption('file');
  await page.getByRole('button', { name: 'Simpan', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Kartu kehidupan', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Cari kartu', exact: true }).fill('Cerita Warga yang Diperbarui');
  await expect(page.locator('.library-card')).toHaveCount(1);
  await expect(page.locator('.library-card [data-icon="file"]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Admin', exact: true }).click();
  await page.getByTestId('admin-tab-kartu').click();
  await page.getByRole('button', { name: 'Sunting kartu Cerita Warga yang Diperbarui', exact: true }).click();
  await page.getByRole('button', { name: 'Kembalikan naskah asli', exact: true }).click();
  await page.getByRole('button', { name: 'Kembalikan', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(fixture.mutations).toEqual(['save-card', 'reset-card']);
  await page.screenshot({ path: '.tmp/admin-cards-laptop.png' });
});

test('admin user and room actions wait for confirmation and revoked access removes private data', async ({ context, page }) => {
  const fixture = adminFixture();
  await mockSupabase(context, undefined, { admin: fixture.handle });
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.getByRole('button', { name: 'Admin', exact: true }).click();
  await page.getByTestId('admin-tab-pengguna').click();
  await page.getByRole('button', { name: 'Tangguhkan', exact: true }).click();
  expect(fixture.mutations).toEqual([]);
  await page.getByRole('dialog').getByRole('button', { name: 'Tangguhkan', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Aktifkan', exact: true })).toBeVisible();
  await page.getByTestId('admin-tab-room').click();
  await page.getByRole('button', { name: 'Tutup room', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Tutup room', exact: true }).click();
  await expect(page.getByTestId('admin-rooms-table').locator('tbody')).toContainText('Invalid');
  await expect(page.getByRole('button', { name: 'Tutup room', exact: true })).toHaveCount(0);
  await page.screenshot({ path: '.tmp/admin-phone.png' });
  const overflow = await page.evaluate(() => [...document.querySelectorAll('body *')].filter(node => node.getBoundingClientRect().right > innerWidth + 1).slice(0, 12).map(node => ({ tag: node.tagName, class: node.className, right: node.getBoundingClientRect().right })));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), JSON.stringify(overflow)).toBe(true);
  fixture.revoke();
  await page.getByRole('button', { name: /Muat ulang|Perbarui data/ }).click();
  await expect(page.getByTestId('admin-panel')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Admin', exact: true })).toHaveCount(0);
});

test('larger tile tracks keep the laptop outer board size and pawn centers aligned', async ({ context, page }) => {
  const fixture = feedbackFixture();
  fixture.setup(game => game.players.forEach((player, index) => { player.position = index * 7 + 1; }));
  await mockSupabase(context, fixture.execute);
  await page.setViewportSize({ width: 1366, height: 768 });
  await loginFeedback(page);
  const geometry = await page.locator('.board-playing').evaluate((board, offsets) => {
    const bounds = board.getBoundingClientRect();
    const corner = board.querySelector('.tile-corner')!.getBoundingClientRect();
    const edge = board.querySelector('.board-tile:not(.tile-corner)')!.getBoundingClientRect();
    const grid = getComputedStyle(board).gridTemplateColumns.split(' ').map(Number.parseFloat);
    const tiles = [...board.querySelectorAll('.board-tile')];
    const alignment = [...board.querySelectorAll<HTMLElement>('.pawn-token')].map((pawn, index) => {
      const tile = tiles[Number(pawn.dataset.position)].getBoundingClientRect();
      const anchor = pawn.querySelector('.pawn-anchor')!.getBoundingClientRect();
      return Math.hypot(anchor.x - tile.x - tile.width / 2, anchor.y - tile.y - tile.height / 2 - offsets[index].y * (bounds.height - 4) / 100);
    });
    return { width: bounds.width, height: bounds.height, corner: corner.width, edgeArea: edge.width * edge.height, oldArea: ((bounds.width - 14) / 11) ** 2, ratio: grid[0] / grid[1], overflow: document.documentElement.scrollWidth > innerWidth, alignment };
  }, [1, 8, 15].map(position => boardPawnOffset(0, 1, position)));
  expect(geometry.width).toBeCloseTo(704, 0);
  expect(geometry.height).toBeCloseTo(geometry.width, 0);
  expect(geometry.ratio).toBeCloseTo(1.65, 1);
  expect(geometry.edgeArea / geometry.oldArea).toBeGreaterThan(1.3);
  expect(geometry.overflow).toBe(false);
  expect(Math.max(...geometry.alignment)).toBeLessThan(2);
  await page.screenshot({ path: '.tmp/larger-tiles-laptop.png' });
});
