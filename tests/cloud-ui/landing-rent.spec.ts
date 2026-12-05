import { test, expect } from '@playwright/test';
import { getMatchTiles } from '../../packages/game/src/index';
import { ids, mockSupabase } from './harness';
import { feedbackFixture, loginFeedback } from './feedback-fixture';

for (const viewport of [{ width: 360, height: 740 }, { width: 1366, height: 768 }]) {
  test(`destination and rent confirmation are clear at ${viewport.width}px and charge only once`, async ({ context, page }) => {
    const fixture = feedbackFixture([0, 0]);
    fixture.setup(state => {
      state.players[0].position = 1;
      state.properties.medan = { ownerId: ids[1], level: 1, toll: false };
    });
    const tile = getMatchTiles(fixture.game)[3];
    await mockSupabase(context, fixture.execute);
    await page.setViewportSize(viewport);
    await loginFeedback(page);
    const dock = page.getByTestId('mobile-controls');
    if (await dock.count()) await dock.locator('[data-quick-action="roll"]').click();
    else await page.locator('[data-action="roll"]').click();
    await expect(page.getByTestId('dice-destination')).toContainText(tile.name);
    await expect(page.getByTestId('dice-destination')).toContainText('Bima_62');
    await expect(page.getByTestId('dice-destination')).toContainText('Rp550.000');
    await expect(page.getByTestId('dice-reveal')).toContainText('tidak memberi kartu tambahan');
    await expect(page.getByTestId('dice-confirm')).toBeInViewport({ ratio: 1 });
    await page.getByTestId('dice-confirm').click();
    const rent = page.getByTestId('rent-confirmation');
    await expect(rent).toBeVisible();
    await expect(rent).toContainText(tile.name);
    await expect(rent.getByTestId('rent-amount')).toHaveText('Rp550.000');
    await expect(rent.getByRole('button', { name: 'Konfirmasi bayar sewa' })).toBeInViewport({ ratio: 1 });
    expect(fixture.game.players[0].cash).toBe(20_000_000);
    expect(fixture.game.players[1].cash).toBe(20_000_000);
    await expect(page.getByTestId('landing-notice')).toContainText(tile.name);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `.tmp/social-rent-${viewport.width}.png` });
    // Closing or reconnecting does not waive or charge the obligation.
    await page.keyboard.press('Escape');
    await expect(rent).toHaveCount(0);
    await page.reload();
    await expect(rent).toBeVisible();
    expect(fixture.game.players[0].cash).toBe(20_000_000);
    await rent.getByRole('button', { name: 'Konfirmasi bayar sewa' }).click();
    await expect(rent).toHaveCount(0);
    expect(fixture.game.players[0].cash).toBe(19_450_000);
    expect(fixture.game.players[1].cash).toBe(20_550_000);
    expect(fixture.actions.filter(action => action.type === 'pay_rent')).toHaveLength(1);
    expect(fixture.game.events?.filter(event => event.kind === 'card_drawn')).toEqual([]);
    expect(fixture.game.turn).toBe(2);
    await page.reload();
    await expect(page.getByTestId('room-code')).toBeVisible();
    await expect(rent).toHaveCount(0);
    expect(fixture.game.players[0].cash).toBe(19_450_000);
  });
}

test('landing announcement survives an automatic next turn on an owned tile', async ({ context, page }) => {
  const fixture = feedbackFixture([0, 0]);
  fixture.setup(state => {
    state.players[0].position = 1;
    state.properties.medan.ownerId = ids[0];
  });
  await mockSupabase(context, fixture.execute);
  await loginFeedback(page);
  await page.locator('[data-action="roll"]').click();
  await page.getByTestId('dice-confirm').click();
  await expect(page.getByTestId('landing-notice')).toContainText('Medan');
  await expect(page.getByTestId('landing-notice')).toContainText('tanahmu sendiri');
  expect(fixture.game.turn).toBe(2);
  expect(fixture.game.events?.filter(event => event.kind === 'card_drawn')).toEqual([]);
  await page.getByRole('button', { name: 'Tutup kabar mendarat' }).click();
  await page.reload();
  await expect(page.getByTestId('room-code')).toBeVisible();
  await expect(page.getByTestId('landing-notice')).toHaveCount(0);
});
