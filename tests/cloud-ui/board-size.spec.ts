import { test, expect } from '@playwright/test';
import { mockSupabase } from './harness';
import { feedbackFixture, loginFeedback } from './feedback-fixture';

test('laptop board starts at a larger readable size and saves local size adjustments', async ({ context, page }) => {
  const fixture = feedbackFixture();
  await mockSupabase(context, fixture.execute);
  await page.setViewportSize({ width: 1366, height: 768 });
  await loginFeedback(page);
  const scale = page.getByTestId('board-scale');
  await expect(scale).toBeVisible({ timeout: 1500 });
  await expect(scale).toHaveText('100%');
  const width = () => page.locator('.board-playing').evaluate(node => node.getBoundingClientRect().width);
  const medium = await width();
  expect(medium).toBeGreaterThan(820);
  expect(medium).toBeLessThan(980);
  const smaller = page.getByRole('button', { name: 'Perkecil ukuran papan', exact: true });
  const larger = page.getByRole('button', { name: 'Perbesar ukuran papan', exact: true });
  await smaller.click();
  await expect(scale).toHaveText('90%');
  expect(await width()).toBeLessThan(medium);
  await larger.click(); await larger.click();
  await expect(scale).toHaveText('110%');
  const preferred = await width();
  expect(preferred).toBeGreaterThan(medium);
  await page.reload();
  await expect(page.getByTestId('room-code')).toBeVisible();
  await expect(scale).toHaveText('110%');
  expect(await width()).toBeCloseTo(preferred, 0);
  await larger.click();
  await expect(scale).toHaveText('120%');
  await expect(larger).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.locator('[data-action="roll"]')).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: '.tmp/board-size-laptop-adjusted.png' });
  for (let step = 0; step < 4; step += 1) await smaller.click();
  await expect(scale).toHaveText('80%');
  await expect(smaller).toBeDisabled();
});

test('phone view retains its readable board and desktop size preference on resize', async ({ context, page }) => {
  await mockSupabase(context, feedbackFixture().execute);
  await page.setViewportSize({ width: 1366, height: 768 });
  await loginFeedback(page);
  await page.getByRole('button', { name: 'Perbesar ukuran papan', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('board-scale')).toHaveCount(0);
  await expect(page.getByTestId('board-viewport')).toHaveAttribute('data-board-mode', 'overview');
  await expect(page.locator('[data-tile-id="pertamina"]')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('mobile-controls')).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(page.getByTestId('board-scale')).toHaveText('110%');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('board sizing remains usable when browser preference storage is unavailable', async ({ context, page }) => {
  await context.addInitScript(() => {
    const get = Storage.prototype.getItem;
    const set = Storage.prototype.setItem;
    Storage.prototype.getItem = function (key) { if (key === 'wni-board-scale') throw new Error('Preference storage blocked'); return get.call(this, key); };
    Storage.prototype.setItem = function (key, value) { if (key === 'wni-board-scale') throw new Error('Preference storage blocked'); return set.call(this, key, value); };
  });
  await mockSupabase(context, feedbackFixture().execute);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await loginFeedback(page);
  await page.getByRole('button', { name: 'Perbesar ukuran papan', exact: true }).click();
  await expect(page.getByTestId('board-scale')).toHaveText('110%');
  expect(errors).toEqual([]);
});
