import { test, expect, type Locator } from '@playwright/test';
import { mockSupabase } from './harness';
import { feedbackFixture, loginFeedback, movementRoll } from './feedback-fixture';

async function renderedContrast(elements: Locator, minimum = 4.5) {
  const failures = await elements.evaluateAll((nodes, threshold) => {
    type Color = number[];
    const rgba = (text: string): Color => {
      const numbers = text.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0];
      if (text.startsWith('color(srgb ')) return [numbers[0] * 255, numbers[1] * 255, numbers[2] * 255, numbers[3] ?? 1];
      return [numbers[0], numbers[1], numbers[2], numbers[3] ?? 1];
    };
    const blend = (front: Color, back: Color): Color => [0, 1, 2].map(index => front[index] * front[3] + back[index] * (1 - front[3])).concat(1);
    const luminance = (color: Color) => color.slice(0, 3).map(channel => {
      const value = channel / 255;
      return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
    }).reduce((sum, channel, index) => sum + channel * [.2126, .7152, .0722][index], 0);
    return nodes.flatMap(node => {
      if (!node.getClientRects().length || node.closest(':disabled')) return [];
      const style = getComputedStyle(node);
      const ancestors: Element[] = [];
      for (let ancestor: Element | null = node; ancestor; ancestor = ancestor.parentElement) ancestors.unshift(ancestor);
      const background = ancestors.reduce((color, ancestor) => blend(rgba(getComputedStyle(ancestor).backgroundColor), color), [255, 255, 255, 1]);
      const foreground = blend(rgba(style.color), background);
      const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
      const ratio = (light + .05) / (dark + .05);
      return ratio + .01 < threshold ? [{ text: node.textContent?.trim().slice(0, 65), className: node.getAttribute('class'), ratio: Number(ratio.toFixed(2)), foreground: style.color, background }] : [];
    });
  }, minimum);
  expect(failures).toEqual([]);
}

for (const width of [390, 1440]) {
  test(`${width}px board controls, card feedback and library use readable rendered colors`, async ({ context, page }) => {
    const fixture = feedbackFixture();
    fixture.setup(state => { state.players[0].position = 9; state.decks.takdir = ['berita-karhutla-gambut-kering']; });
    await mockSupabase(context, fixture.execute);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await loginFeedback(page);
    await renderedContrast(page.locator('.main-nav button, .board-current-location strong, .board-current-location small, .board-caption, .tile-name, .tile-price, .connection-status, .game-history p, .player-identity small'));
    await renderedContrast(page.locator('.avatar svg'), 3);
    if (width === 390) {
      const pawn = await page.locator('.pawn-mine .pawn-body').boundingBox();
      const dock = await page.getByTestId('mobile-controls').boundingBox();
      expect(pawn!.y + pawn!.height).toBeLessThan(dock!.y);
    }
    if (width === 1440) {
      const board = await page.locator('.board-playing').boundingBox();
      expect(board!.width).toBeCloseTo(board!.height, 0);
      expect(board!.x).toBeGreaterThanOrEqual(0);
      expect(board!.x + board!.width).toBeLessThanOrEqual(1440);
      const bottomRowTile = page.locator('[data-tile-id="aceh"]');
      await bottomRowTile.scrollIntoViewIfNeeded();
      await expect(bottomRowTile).toBeInViewport({ ratio: 1 });
      await page.evaluate(() => scrollTo(0, 0));
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
      await expect(page.locator('[data-action="roll"]')).toBeInViewport({ ratio: 1 });
    }
    await page.screenshot({ path: `.tmp/feedback-board-${width}.png` });
    await movementRoll(page);
    const popup = page.getByRole('dialog');
    await expect(popup.getByRole('heading', { name: 'Karhutla: Penjagaan Titik Rawan', exact: true })).toBeVisible();
    await expect(popup.locator('[data-action="effect_roll"]')).toBeInViewport({ ratio: 1 });
    await renderedContrast(popup.locator('h2, .feedback-deck-label, .feedback-tone, .feedback-player, .card-event-flavor, .effect-list p, .text-red, .roll-values, .button, .option-button small'));
    await page.screenshot({ path: `.tmp/feedback-card-${width}.png` });
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Kartu kehidupan', exact: true }).click();
    await expect(page.locator('.library-card')).toHaveCount(290);
    await renderedContrast(page.locator('.library-card h3, .library-card p, .library-card .card-sentiment, .filter-tabs button, .library-deck-art > div'));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
