import { test, expect } from '@playwright/test';
import * as engine from '../../packages/game/src/index';
import type { AdminAbuseAction, AdminAbuseState } from '../../packages/game/src/admin-abuse';
import type { GameAction, GameState } from '../../packages/game/src/types';
import type { CloudCommand } from '../../packages/cloud/src/types';
import type { RoomView } from '../../packages/protocol/src/index';
import { displayUsernames, ids, mockSupabase, usernames } from './harness';
import { loginFeedback } from './feedback-fixture';

function abuseFixture(legacyProjection = false) {
  let game: GameState & { adminAbuse?: AdminAbuseState } = engine.createGame(ids.map((id, i) => ({ id, name: displayUsernames[i], character: i })), () => .5);
  let revision = 10;
  let allowed = true;
  let showAdminBadge = true;
  let rejectBadge = false;
  const submitted: AdminAbuseAction[] = [];
  const room = (actor: string): RoomView => ({
    code: 'POP234', hostId: ids[1], myPlayerId: actor, status: 'playing', revision,
    players: ids.map((id, i) => ({ id, name: displayUsernames[i], character: i, ready: true, connected: true, ...(id === ids[0] && allowed && showAdminBadge ? { isAdmin: true } : {}) })),
    game: engine.getGameView(game, actor, { includeAdminAbuse: legacyProjection || actor === ids[0] && allowed }),
  });
  return {
    submitted,
    get game() { return game; },
    revoke() { allowed = false; },
    rejectBadgeChange() { rejectBadge = true; },
    setup(prepare: (state: GameState) => void) { prepare(game); },
    advance(actor: string, action: GameAction) { game = engine.applyGameAction(game, actor, action, () => .2); revision++; },
    async admin(actor: string, body: Record<string, unknown>) {
      if (body.action === 'badge-visibility') {
        if (rejectBadge) return { status: 503, response: { ok: false, code: 'RETRYABLE' as const, error: 'Badge belum dapat disimpan.' } };
        if (actor !== ids[0] || !allowed || typeof body.showAdminBadge !== 'boolean') return { status: 403, response: { ok: false, code: 'FORBIDDEN' as const } };
        showAdminBadge = body.showAdminBadge;
      }
      return { response: { ok: true, access: { isAdmin: actor === ids[0] && allowed, suspended: false, showAdminBadge }, cardCopies: {} } };
    },
    async execute(actor: string, command: CloudCommand) {
      if (command.event === 'game:admin-abuse') {
        if (!allowed || actor !== ids[0]) return { ok: false, error: 'Akses admin sudah dicabut.', room: room(actor) };
        const payload = command.payload as { version: number; action: AdminAbuseAction };
        if (payload.version !== game.version) return { ok: false, error: 'Versi kedaluwarsa.', room: room(actor) };
        game = engine.applyAdminAbuseAction(game, actor, payload.action, () => .5);
        submitted.push(payload.action); revision++;
      }
      if (command.event === 'game:action') {
        const payload = command.payload as { version: number; action: GameAction };
        if (payload.version !== game.version) return { ok: false, error: 'Versi kedaluwarsa.', room: room(actor) };
        game = engine.applyGameAction(game, actor, payload.action, () => .2); revision++;
      }
      return { ok: true, room: room(actor) };
    },
  };
}

test('a participating non-host admin can enable abuse, fund a target, and grant Gajian-bound protection', async ({ context, page }) => {
  const fixture = abuseFixture();
  await mockSupabase(context, fixture.execute, { admin: fixture.admin });
  await loginFeedback(page);
  await expect(page.getByLabel('Admin terverifikasi').first()).toBeVisible();
  await page.screenshot({ path: '.tmp/admin-abuse-badge-desktop.png' });
  await page.getByRole('button', { name: 'Admin Abuse', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Admin Abuse', exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/melewati Gajian lagi/).first()).toBeVisible();
  await dialog.getByRole('switch', { name: 'Aktifkan Admin Abuse', exact: true }).click();
  await expect(dialog.getByRole('switch')).toBeChecked();
  await dialog.getByLabel('Pemain sasaran', { exact: true }).selectOption(ids[1]);
  await dialog.getByLabel('Nominal uang', { exact: true }).fill('1250000');
  await dialog.getByRole('button', { name: 'Tambah uang', exact: true }).click();
  await expect.poll(() => fixture.game.players[1].cash).toBe(21_250_000);
  await dialog.getByRole('button', { name: 'Bebas pajak', exact: true }).click();
  await expect.poll(() => fixture.game.adminAbuse?.effects[ids[1]]?.taxUntilLap).toBe(1);
  await expect(dialog).toContainText('Bima_62');
  await expect(dialog.getByRole('button', { name: 'Akhiri giliran', exact: true })).toHaveCount(0);
  expect(fixture.submitted.map(action => action.type)).toEqual(['toggle', 'add_cash', 'protect_tax']);
  await dialog.evaluate(node => node.scrollTo({ top: 0 }));
  await page.screenshot({ path: '.tmp/admin-abuse-controls-desktop.png' });
});

test('phone admin controls configure the next die and disabling clears unused effects without undoing cash', async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = abuseFixture();
  await mockSupabase(context, fixture.execute, { admin: fixture.admin });
  await loginFeedback(page);
  await page.getByRole('button', { name: 'Admin Abuse', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Admin Abuse', exact: true });
  await dialog.getByRole('switch', { name: 'Aktifkan Admin Abuse', exact: true }).click();
  await expect(dialog.getByRole('switch')).toBeChecked();
  await dialog.getByLabel('Pemain sasaran', { exact: true }).selectOption(ids[1]);
  await dialog.getByRole('button', { name: 'Kebal semua kartu', exact: true }).click();
  await dialog.getByLabel('Konteks dadu', { exact: true }).selectOption('card');
  await dialog.getByLabel('Dadu 1', { exact: true }).selectOption('6');
  await dialog.getByRole('button', { name: 'Atur dadu berikutnya', exact: true }).click();
  await expect.poll(() => fixture.game.adminAbuse?.effects[ids[1]]?.nextDice).toEqual({ context: 'card', values: [6] });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const bounds = await dialog.boundingBox();
  expect(bounds && bounds.width <= 390).toBeTruthy();
  await dialog.evaluate(node => node.scrollTo({ top: 0 }));
  await page.screenshot({ path: '.tmp/admin-abuse-controls-phone.png' });
  await dialog.getByRole('switch').click();
  await expect.poll(() => fixture.game.adminAbuse?.enabled).toBe(false);
  expect(fixture.game.adminAbuse?.effects).toEqual({});
  await dialog.getByRole('button', { name: 'Tutup', exact: true }).click();
  await expect(page.getByTestId('admin-abuse-status')).toContainText('Pernah memakai Admin Abuse');
  await expect(page.getByTestId('mobile-controls').locator('[data-quick-action="roll"]')).toBeVisible();
});

test('a normal player sees no admin abuse status, history, notification, or controls', async ({ context, page }) => {
  const fixture = abuseFixture();
  await fixture.execute(ids[0], { event: 'game:admin-abuse', requestId: 'setup-admin-mode', payload: { version: fixture.game.version, action: { type: 'toggle', enabled: true } } });
  await fixture.execute(ids[0], { event: 'game:admin-abuse', requestId: 'setup-admin-cash', payload: { version: fixture.game.version, action: { type: 'add_cash', playerId: ids[1], amount: 1_000_000 } } });
  await mockSupabase(context, fixture.execute, { admin: fixture.admin });
  await loginFeedback(page, 1);
  await expect(page.getByTestId('admin-abuse-status')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Admin Abuse', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Lihat efek admin', exact: true })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Admin Abuse', exact: true })).toHaveCount(0);
  await expect(page.locator('.game-history')).not.toContainText(/admin abuse|kebal kartu|bebas pajak/i);
  await expect(page.getByRole('status').filter({ hasText: /admin abuse/i })).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('room-code')).toHaveText('POP234');
  await expect(page.getByTestId('admin-abuse-status')).toHaveCount(0);
});

test('a normal player cannot open admin history from a legacy projection containing private mode state', async ({ context, page }) => {
  const fixture = abuseFixture(true);
  await fixture.execute(ids[0], { event: 'game:admin-abuse', requestId: 'legacy-mode', payload: { version: 0, action: { type: 'toggle', enabled: true } } });
  await mockSupabase(context, fixture.execute, { admin: fixture.admin });
  await loginFeedback(page, 1);
  await expect(page.getByTestId('admin-abuse-status')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Lihat efek admin', exact: true })).toHaveCount(0);
});

test('an admin can hide its badge persistently while retaining secret controls and restore it', async ({ context, page }) => {
  const fixture = abuseFixture();
  await mockSupabase(context, fixture.execute, { admin: fixture.admin });
  await loginFeedback(page);
  await page.getByRole('button', { name: 'Akun admin', exact: true }).click();
  const account = page.getByRole('dialog', { name: 'Akun warga.', exact: true });
  const badge = account.getByRole('switch', { name: 'Tampilkan badge admin', exact: true });
  await expect(badge).toBeChecked();
  await badge.click();
  await expect(badge).not.toBeChecked();
  await expect(page.getByLabel('Admin terverifikasi')).toHaveCount(0);
  await account.getByRole('button', { name: 'Tutup', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Admin', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Admin Abuse', exact: true }).click();
  const abuse = page.getByRole('dialog', { name: 'Admin Abuse', exact: true });
  await abuse.getByRole('switch', { name: 'Aktifkan Admin Abuse', exact: true }).click();
  await expect(abuse.getByRole('switch')).toBeChecked();
  await page.reload();
  await expect(page.getByTestId('room-code')).toHaveText('POP234');
  await expect(page.getByLabel('Admin terverifikasi')).toHaveCount(0);
  await page.getByRole('button', { name: 'Akun admin', exact: true }).click();
  await expect(badge).not.toBeChecked();
  await badge.click();
  await expect(badge).toBeChecked();
  await expect(page.getByLabel('Admin terverifikasi').first()).toBeVisible();
});

test('hiding the admin badge also hides the welcome identity and survives reload before joining a room', async ({ context, page }) => {
  const fixture = abuseFixture();
  await mockSupabase(context, undefined, { admin: fixture.admin });
  await page.goto('/');
  await page.getByLabel('Username', { exact: true }).fill(usernames[0]);
  await page.getByLabel('Password', { exact: true }).fill('warga-bersama-2026');
  await page.getByRole('button', { name: 'Masuk & mulai main', exact: true }).click();
  const identity = page.getByTestId('account-name');
  await expect(identity.getByLabel('Admin terverifikasi')).toBeVisible();
  await page.getByRole('button', { name: 'Akun admin', exact: true }).click();
  const account = page.getByRole('dialog', { name: 'Akun warga.', exact: true });
  const badge = account.getByRole('switch', { name: 'Tampilkan badge admin', exact: true });
  await badge.click();
  await expect(badge).not.toBeChecked();
  await expect(page.getByLabel('Admin terverifikasi')).toHaveCount(0);
  await account.getByRole('button', { name: 'Tutup', exact: true }).click();
  await page.reload();
  await expect(identity).toBeVisible();
  await expect(page.getByLabel('Admin terverifikasi')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Admin', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Akun admin', exact: true }).click();
  await expect(badge).not.toBeChecked();
  await badge.click();
  await expect(identity.getByLabel('Admin terverifikasi')).toBeVisible();
});

test('a rejected badge preference keeps the visible badge and gives a private retryable error', async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = abuseFixture();
  fixture.rejectBadgeChange();
  await mockSupabase(context, fixture.execute, { admin: fixture.admin });
  await loginFeedback(page);
  await page.getByRole('button', { name: 'Akun admin', exact: true }).click();
  const account = page.getByRole('dialog', { name: 'Akun warga.', exact: true });
  const badge = account.getByRole('switch', { name: 'Tampilkan badge admin', exact: true });
  await badge.click();
  await expect(badge).toBeChecked();
  await expect(account.getByRole('alert')).toContainText('Badge belum dapat disimpan');
  await expect(account.getByLabel('Admin terverifikasi')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('revoking an unused admin mode closes its dialog and preserves the game with a visible error', async ({ context, page }) => {
  const fixture = abuseFixture();
  await mockSupabase(context, fixture.execute, { admin: fixture.admin });
  await loginFeedback(page);
  await page.getByRole('button', { name: 'Admin Abuse', exact: true }).click();
  fixture.revoke();
  const dialog = page.getByRole('dialog', { name: 'Admin Abuse', exact: true });
  await dialog.getByRole('switch').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText('Akses admin sudah dicabut');
  expect(fixture.game.adminAbuse).toBeUndefined();
  expect(fixture.game.version).toBe(0);
});

test('an eliminated admin cannot strand feedback behind an unused admin dialog', async ({ context, page }) => {
  const fixture = abuseFixture();
  await mockSupabase(context, fixture.execute, { admin: fixture.admin });
  await loginFeedback(page);
  await page.getByRole('button', { name: 'Admin Abuse', exact: true }).click();
  fixture.advance(ids[0], { type: 'resign' });
  await expect(page.getByRole('dialog', { name: 'Admin Abuse', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Admin Abuse', exact: true })).toHaveCount(0);
  expect(fixture.game.status).toBe('playing');
});

test('a card-protected pawn previews forward movement during Arus Balik and expires at Gajian', async ({ context, page }) => {
  const fixture = abuseFixture();
  await fixture.execute(ids[0], { event: 'game:admin-abuse', requestId: 'direction-mode', payload: { version: 0, action: { type: 'toggle', enabled: true } } });
  await fixture.execute(ids[0], { event: 'game:admin-abuse', requestId: 'direction-protect', payload: { version: 1, action: { type: 'protect_cards', playerId: ids[0] } } });
  fixture.setup(game => { game.players[0].position = 38; game.direction = -1; game.reverseTurns = 6; });
  fixture.advance(ids[0], { type: 'roll' });
  await mockSupabase(context, fixture.execute, { admin: fixture.admin });
  await loginFeedback(page);
  await expect(page.locator('.board-route-note')).toContainText('4 langkah maju');
  await expect(page.locator(`[data-tile-id="${engine.TILES[2].id}"]`)).toHaveClass(/tile-destination/);
  await page.getByTestId('dice-confirm').click();
  await expect.poll(() => fixture.game.players[0].laps).toBe(1);
  expect(fixture.game.adminAbuse?.effects[ids[0]]?.cardsUntilLap).toBeUndefined();
});

test('an immunity-skipped card popup explains why its effects did not apply', async ({ context, page }) => {
  const fixture = abuseFixture();
  await fixture.execute(ids[0], { event: 'game:admin-abuse', requestId: 'skip-card-mode', payload: { version: 0, action: { type: 'toggle', enabled: true } } });
  await fixture.execute(ids[0], { event: 'game:admin-abuse', requestId: 'skip-card-protect', payload: { version: 1, action: { type: 'protect_cards', playerId: ids[0] } } });
  fixture.setup(game => { game.players[0].position = 8; game.decks.takdir = ['doa-orang-tua']; });
  await mockSupabase(context, fixture.execute, { admin: fixture.admin });
  await loginFeedback(page);
  await page.locator('[data-action="roll"]').click();
  await page.getByTestId('dice-confirm').click();
  const card = page.getByTestId('card-reveal');
  await expect(card).toBeVisible();
  await expect(card).toContainText('Kartu ini dilewati');
  await expect(card.locator('.card-event-effects')).toHaveCount(0);
  expect(fixture.game.players[0].hand).toEqual([]);
  await card.getByRole('button', { name: 'Kembali ke papan', exact: true }).click();
});
