import { test, expect } from '@playwright/test';
import { feedbackFixture, loginFeedback, movementRoll } from './feedback-fixture';
import { displayUsernames, ids, mockSupabase } from './harness';

for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
  test(`${viewport.width}px returns to an actionable turn after consecutive skipped humans without a skip click`, async ({ context, page }) => {
    const fixture = feedbackFixture([0, .2]);
    fixture.setup(state => {
      state.players[0].position = 2;
      state.players[1].skipTurns = 1;
      state.players[2].skipTurns = 1;
      state.players[2].position = -1;
      state.players[2].bekasiReturn = 12;
    });
    await mockSupabase(context, fixture.execute);
    await page.setViewportSize(viewport);
    await loginFeedback(page);
    await movementRoll(page);
    await expect.poll(() => fixture.game.turn).toBe(4);
    expect(fixture.game.decision).toMatchObject({ playerId: ids[0], kind: 'roll' });
    expect(fixture.game.players.map(player => player.skipTurns)).toEqual([0, 0, 0]);
    expect(fixture.game.players[2]).toMatchObject({ position: 12, bekasiReturn: null });
    await expect(page.locator('[data-action="skip_turn"], [data-quick-action="skip_turn"]')).toHaveCount(0);
    const controls = viewport.width < 600 ? page.getByTestId('mobile-controls') : page.getByTestId('turn-panel');
    await expect(controls).toContainText(displayUsernames[0]);
    await expect(controls.locator(viewport.width < 600 ? '[data-quick-action="roll"]' : '[data-action="roll"]')).toBeInViewport({ ratio: 1 });
    expect(fixture.actions.map(action => action.type)).toEqual(['roll', 'confirm_dice']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
