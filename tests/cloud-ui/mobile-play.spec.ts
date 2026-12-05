import { test, expect, type Page } from '@playwright/test';
import { applyGameAction, createGame, getGameView, TILES } from '../../packages/game/src/index';
import type { GameAction, GameState } from '../../packages/game/src/types';
import type { RoomView } from '../../packages/protocol/src/index';
import { displayUsernames, ids, mockSupabase, usernames } from './harness';

function mobileGame() {
  let state = createGame(ids.map((id, index) => ({ id, name: displayUsernames[index], character: index })), () => .5);
  let revision = 10;
  let randomIndex = 0;
  const actions: GameAction[] = [];
  const rng = () => randomIndex++ % 2 ? .6 : .2;
  const room = (): RoomView => ({
    code: 'MOB234', hostId: ids[0], myPlayerId: ids[0], status: state.status, revision,
    players: ids.map((id, index) => ({ id, name: displayUsernames[index], character: index, ready: true, connected: true })),
    game: getGameView(state, ids[0]),
  });
  return {
    get state() { return state; },
    actions,
    setup: (configure: (game: GameState) => void) => configure(state),
    execute: async (actor: string, command: { event: string; payload?: unknown }) => {
      if (command.event === 'game:action') {
        const action = (command.payload as { action: GameAction }).action;
        state = applyGameAction(state, actor, action, rng);
        actions.push(action); revision += 1;
      }
      return { ok: true, room: room() };
    },
  };
}

async function loginToGame(page: Page) {
  await page.goto('/');
  await page.getByLabel('Username', { exact: true }).fill(usernames[0]);
  await page.getByLabel('Password', { exact: true }).fill('warga-bersama-2026');
  await page.getByRole('button', { name: 'Masuk & mulai main', exact: true }).click();
  await expect(page.getByTestId('turn-panel')).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
}

for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 740 }]) {
  test(`phone ${viewport.width}px can roll and finish its choices beside the board without page scrolling`, async ({ context, page }) => {
    const fixture = mobileGame();
    await mockSupabase(context, fixture.execute);
    await page.setViewportSize(viewport);
    await loginToGame(page);
    const dock = page.getByTestId('mobile-controls');
    await expect(dock).toBeInViewport({ ratio: 1 });
    await expect(dock.locator('[data-quick-action="roll"]')).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await dock.locator('[data-quick-action="roll"]').click();
    await expect(page.getByTestId('dice-confirm')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dock.locator('[data-quick-action="confirm_dice"]')).toBeInViewport({ ratio: 1 });
    await dock.locator('[data-quick-action="confirm_dice"]').click();
    await expect(dock.locator('[data-quick-action="decline_buy"]')).toBeInViewport({ ratio: 1 });
    await dock.locator('[data-quick-action="decline_buy"]').click();
    await expect.poll(() => fixture.state.decision.playerId).toBe(ids[1]);
    await expect(page.getByRole('button', { name: 'Akhiri giliran', exact: true })).toHaveCount(0);
    await expect(dock).toContainText(displayUsernames[1]);
    expect(fixture.actions.map(action => action.type)).toEqual(['roll', 'confirm_dice', 'decline_buy']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(dock).toBeInViewport({ ratio: 1 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `.tmp/mobile-fast-play-${viewport.width}.png` });
  });
}

for (const phase of ['court', 'jail', 'card'] as const) {
  test(`phone ${phase} dice is directly reachable without scrolling`, async ({ context, page }) => {
    const fixture = mobileGame();
    const action = phase === 'court' ? 'court_roll' : phase === 'jail' ? 'jail_roll' : 'effect_roll';
    fixture.setup(state => {
      if (phase === 'jail') { state.players[0].jailed = true; state.players[0].position = TILES.findIndex(tile => tile.kind === 'jail'); }
      if (phase === 'card') state.pendingContext = { type: 'card_roll', effect: { type: 'roll', outcomes: [{ values: [1, 2, 3, 4, 5, 6], text: 'Biaya ringan', effects: [{ type: 'pay', amount: 100000 }] }] } };
      state.decision = { playerId: ids[0], kind: phase === 'court' ? 'court' : phase === 'jail' ? 'jail' : 'roll', title: phase === 'court' ? 'Pengadilan' : phase === 'jail' ? 'Di Lapas' : 'Lempar dadu kartu', description: 'Hasil menentukan langkah berikutnya.', options: [{ id: 'roll', label: phase === 'jail' ? 'Lempar 2 dadu' : 'Lempar 1 dadu', action: { type: action }, tone: 'primary' }] };
    });
    await mockSupabase(context, fixture.execute);
    await page.setViewportSize({ width: 390, height: 844 });
    await loginToGame(page);
    if (phase === 'court') await page.getByRole('button', { name: 'Tutup', exact: true }).click();
    const quick = page.getByTestId('mobile-controls').locator(`[data-quick-action="${action}"]`);
    await expect(quick).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await quick.click();
    if (phase === 'court') await page.getByTestId('court-hearing').getByRole('button', { name: 'Lempar dadu Pengadilan', exact: true }).click();
    await expect.poll(() => fixture.actions.length).toBe(1);
    expect(fixture.actions[0].type).toBe(action);
  });
}

test('phone can inspect the table and Main Dukun choices while its board position stays in place', async ({ context, page }) => {
  const fixture = mobileGame();
  fixture.setup(state => { state.players[0].hand = ['main-dukun']; });
  await mockSupabase(context, fixture.execute);
  await page.setViewportSize({ width: 390, height: 844 });
  await loginToGame(page);
  const dock = page.getByTestId('mobile-controls');
  await dock.locator('[data-quick-action="roll"]').click();
  await expect(page.getByTestId('dice-confirm')).toBeVisible();
  await page.keyboard.press('Escape');
  await dock.getByRole('button', { name: 'Semua pilihan giliran', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Pilihan giliranmu' });
  await expect(sheet.getByLabel('Ubah dadu 1')).toBeVisible();
  await sheet.getByLabel('Ubah dadu 1').selectOption('dukun-0-5');
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => fixture.state.dice[0]).toBe(5);
  await dock.getByRole('button', { name: 'Lihat detail meja', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Mejamu, sekilas' })).toContainText(displayUsernames[1]);
  await page.keyboard.press('Escape');
  await expect(dock).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('phone board focus pans inside its viewport and leaves the quick controls reachable', async ({ context, page }) => {
  const fixture = mobileGame();
  fixture.setup(state => { state.players[0].position = 37; });
  await mockSupabase(context, fixture.execute);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await loginToGame(page);
  const position = page.getByTestId('board-current-location');
  await expect(position).toContainText(TILES[37].name);
  await expect(page.getByTestId('board-viewport')).toHaveAttribute('data-board-mode', 'overview');
  await expect(page.locator(`[data-tile-id="${TILES[37].id}"]`)).toBeInViewport({ ratio: 1 });
  await expect(page.locator('[data-tile-id="pertamina"]')).toBeInViewport({ ratio: 1 });
  await page.getByTestId('board-focus-control').click();
  const viewport = page.getByTestId('board-viewport');
  await expect(viewport).toHaveAttribute('data-board-mode', 'detail');
  expect(await page.locator('.board-playing').evaluate(node => node.getBoundingClientRect().width)).toBeGreaterThanOrEqual(960);
  expect(await page.locator('.board-playing .tile-name').first().evaluate(node => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(11.5);
  await expect(page.getByTestId('board-zoom-control')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => viewport.evaluate(node => node.scrollLeft)).toBeGreaterThan(0);
  await expect(page.locator(`[data-tile-id="${TILES[37].id}"]`)).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await expect(page.getByTestId('mobile-controls')).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: '.tmp/mobile-board-focus.png' });
  await page.getByTestId('board-zoom-control').click();
  await expect(page.getByTestId('board-zoom-control')).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => viewport.evaluate(node => node.scrollLeft)).toBe(0);
  await expect(position).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('phone quick controls yield to the card library and return with the table', async ({ context, page }) => {
  const fixture = mobileGame();
  await mockSupabase(context, fixture.execute);
  await page.setViewportSize({ width: 390, height: 844 });
  await loginToGame(page);
  await page.getByRole('button', { name: 'Kartu kehidupan', exact: true }).click();
  await expect(page.getByTestId('mobile-controls')).toHaveCount(0);
  await expect(page.locator('.library-card')).toHaveCount(290);
  await page.getByRole('button', { name: 'Meja bermain', exact: true }).click();
  await expect(page.getByTestId('mobile-controls').locator('[data-quick-action="roll"]')).toBeInViewport({ ratio: 1 });
});

test('phone choices show their price and expose the full tradeoff before selecting', async ({ context, page }) => {
  const fixture = mobileGame();
  fixture.setup(state => {
    const options = [
      { id: 'pay', label: 'Tuntaskan sekarang', description: 'Bayar Rp650.000.', effects: [{ type: 'pay' as const, amount: 650000 }] },
      { id: 'wait', label: 'Pilih menunggu', description: 'Lewati satu giliran tanpa membayar biaya.', effects: [{ type: 'skip' as const, turns: 1 }] },
    ];
    state.pendingContext = { type: 'choice', effect: { type: 'choice', options } };
    state.decision = { playerId: ids[0], kind: 'choice', title: 'Izin Dua Jalur', description: 'Pilih cara menyelesaikan dokumen.', options: options.map(option => ({ id: option.id, label: option.label, description: option.description, action: { type: 'choose', optionId: option.id }, tone: 'primary' })) };
  });
  await mockSupabase(context, fixture.execute);
  await page.setViewportSize({ width: 360, height: 740 });
  await loginToGame(page);
  const dock = page.getByTestId('mobile-controls');
  await expect(dock).toContainText('Bayar Rp650.000.');
  await dock.getByRole('button', { name: 'Semua pilihan giliran', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Pilihan giliranmu' });
  await expect(sheet).toContainText('Lewati satu giliran tanpa membayar biaya.');
  await sheet.getByRole('button', { name: /Pilih menunggu/ }).click();
  await expect.poll(() => fixture.state.decision.playerId).toBe(ids[1]);
  expect(fixture.state.players[0].cash).toBe(20000000);
  expect(fixture.state.players[0].skipTurns).toBe(1);
});
