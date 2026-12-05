import { test, expect } from '@playwright/test';
import { createPropertyEconomy } from '../../packages/game/src/market';
import { ids, mockSupabase } from './harness';
import { feedbackFixture, loginFeedback } from './feedback-fixture';

test('board, city dialog, and owned assets display the match values after a new projection', async ({ context, page }) => {
  const fixture = feedbackFixture();
  fixture.setup(game => {
    game.propertyEconomy = createPropertyEconomy(() => .5);
    game.propertyEconomy.aceh = { price: 1_150_000, rents: [130_000, 240_000, 450_000], buildCost: 600_000, upgradeCost: 900_000 };
    game.players[0].position = 1;
    game.properties.aceh.ownerId = ids[0];
  });
  await mockSupabase(context, fixture.execute);
  await loginFeedback(page);
  await expect(page.locator('[data-tile-id="aceh"]')).toHaveAccessibleName(/harga Rp1.150.000/);
  await page.locator('[data-tile-id="aceh"]').click();
  const detail = page.getByRole('dialog');
  await expect(detail.locator('.property-value')).toContainText('Rp1.150.000');
  await expect(detail.locator('.rent-table')).toContainText('Rp130.000');
  await expect(detail.locator('.rent-table')).toContainText('Rp240.000');
  await expect(detail.locator('.rent-table')).toContainText('Rp450.000');
  await expect(detail).toContainText('Bangun Subsidi Rp600.000');
  await page.waitForResponse(response => response.url().includes('/functions/v1/game') && response.request().postDataJSON()?.event === 'room:heartbeat');
  await expect(detail).toContainText('Petak 01');
  await detail.getByRole('button', { name: 'Kembali ke papan', exact: true }).click();
  await page.locator('.your-wallet .text-button').click();
  await expect(page.getByRole('dialog').locator('.asset-list')).toContainText('Rp1.150.000');
});

test('old matches retain their reference prices', async ({ context, page }) => {
  const fixture = feedbackFixture();
  await mockSupabase(context, fixture.execute);
  await loginFeedback(page);
  await expect(page.locator('[data-tile-id="aceh"]')).toHaveAccessibleName(/harga Rp750.000/);
});

test('saved city identities and wage sources stay consistent across board, assets, and reconnect', async ({ context, page }) => {
  const fixture = feedbackFixture();
  fixture.setup(game => {
    game.propertyEconomy = { aceh: { price: 3_000_000, rents: [750_000, 1_500_000, 2_400_000], buildCost: 750_000, upgradeCost: 950_000 } };
    Object.assign(game, { propertyCities: { aceh: {
      regionCode: '3275', name: 'Bekasi', provinceCode: '32', provinceName: 'Jawa Barat',
      group: 'Jawa', color: '#d96767', year: 2026, wage: 5_999_443, wageType: 'UMK',
      sourceUrl: 'https://jdih.jabarprov.go.id/page/eksekusi_download/32/2025kg00320862.pdf',
      sourceTitle: 'Kepgub Jawa Barat 561.7/Kep.862-Kesra/2025',
    } } });
    game.players[0].position = 1;
    game.properties.aceh.ownerId = ids[0];
  });
  await mockSupabase(context, fixture.execute);
  await loginFeedback(page);
  const tile = page.locator('[data-tile-id="aceh"]');
  await expect(tile).toHaveAccessibleName(/Bekasi.*harga Rp3.000.000/);
  await tile.click();
  const detail = page.getByRole('dialog');
  await expect(detail.getByRole('heading', { name: 'Bekasi', exact: true })).toBeVisible();
  await expect(detail.getByTestId('property-wage')).toContainText('UMK 2026');
  await expect(detail.getByTestId('property-wage')).toContainText('Rp5.999.443');
  await expect(detail.getByRole('link', { name: /sumber upah/i })).toHaveAttribute('href', /jdih\.jabarprov\.go\.id/);
  await expect(detail).not.toContainText('Nilai adaptasi untuk permainan digital.');
  await detail.getByRole('button', { name: 'Kembali ke papan', exact: true }).click();
  await page.locator('.your-wallet .text-button').click();
  await expect(page.getByRole('dialog').locator('.asset-list')).toContainText('Bekasi');
  await page.getByRole('button', { name: 'Tutup', exact: true }).click();
  await page.reload();
  await expect(tile).toHaveAccessibleName(/Bekasi.*harga Rp3.000.000/);
  await expect(page.getByTestId('board-market-note')).toContainText(/kota.*UMK|UMK.*kota/);
});
