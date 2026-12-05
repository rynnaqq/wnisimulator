import { test, expect } from '@playwright/test';
import { createCloudService } from '../../packages/cloud/src/index';
import { createPgCloudStore } from '../cloud/helpers/pg-cloud-store';
import { mockSupabase, usernames } from './harness';

test('starting a phone match returns to the board once and keeps the dice in view', async ({ context, page }) => {
  test.setTimeout(120000);
  const backend = await createPgCloudStore();
  const service = createCloudService(backend.store, { rng: () => .3 });
  try {
    await mockSupabase(context, service.execute);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.getByLabel('Username', { exact: true }).fill(usernames[0]);
    await page.getByLabel('Password', { exact: true }).fill('warga-bersama-2026');
    await page.getByRole('button', { name: 'Masuk & mulai main', exact: true }).click();
    await page.getByRole('button', { name: 'Main dengan 1 komputer', exact: true }).click();
    await expect(page.getByTestId('room-code')).toBeVisible();
    await page.getByRole('button', { name: 'Siap main', exact: true }).click();
    const start = page.getByRole('button', { name: 'Mulai permainan', exact: true });
    await start.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
    await start.click();
    const roll = page.getByTestId('mobile-controls').locator('[data-quick-action="roll"]');
    await expect(roll).toBeInViewport({ ratio: 1 });
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    await expect(page.getByTestId('board-current-location')).toBeInViewport({ ratio: 1 });
    // Subsequent view updates must not snap the page back while inspecting the table.
    await page.evaluate(() => window.scrollTo(0, 200));
    await roll.click();
    await expect(page.getByTestId('dice-confirm')).toBeVisible();
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
  } finally { await backend.close(); }
});
