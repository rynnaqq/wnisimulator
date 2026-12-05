import { test, expect } from '@playwright/test';
import { CARD_BY_ID } from '../../packages/content/src/index';
import { mockSupabase } from './harness';

for (const viewport of [{ width: 360, height: 740 }, { width: 1366, height: 768 }]) {
  test(`checked facts and simulated consequences stay separate at ${viewport.width}px`, async ({ context, page }) => {
    await mockSupabase(context);
    await page.setViewportSize(viewport);
    await page.goto('/');
    await page.getByRole('button', { name: 'Kartu kehidupan', exact: true }).click();
    await expect(page.locator('.library-card')).toHaveCount(290);
    const examples = [
      ['berita-program-kopdes-ruko', 'kop.go.id'],
      ['berita-program-sr-asrama', 'sekolahrakyat.kemensos.go.id'],
      ['berita-horeg-kaca-getar', 'mui.or.id'],
      ['berita-padel-komunitas', 'rri.co.id'],
      ['berita-longsor-jalur', 'bnpb.go.id'],
    ] as const;
    for (const [id, domain] of examples) {
      const card = CARD_BY_ID[id];
      await page.getByRole('searchbox', { name: 'Cari kartu', exact: true }).fill(card.title);
      await page.locator('.library-card').filter({ has: page.getByRole('heading', { name: card.title, exact: true }) }).click();
      const dialog = page.getByRole('dialog');
      const contextText = dialog.getByTestId('card-news-context');
      await expect(contextText).toHaveText(card.text.split('Efek permainan:')[0].trim());
      await expect(contextText).not.toContainText('Efek permainan:');
      await expect(contextText).not.toContainText('kamu');
      await expect(dialog.getByRole('heading', { name: 'Efek permainan', exact: true })).toBeVisible();
      await expect(dialog.locator('.effect-list').first()).toBeVisible();
      await expect(dialog.locator(`a[href*="${domain}"]`)).toHaveCount(1);
      await expect(dialog).toContainText('bukan biaya resmi');
      if (id === 'berita-program-sr-asrama') await expect(contextText).toContainText('diproyeksikan');
      if (id === 'berita-longsor-jalur') {
        await expect(dialog.locator('.effect-list').first()).toContainText('tanpa gaji');
        await expect(dialog.locator('.effect-list').first()).toContainText('Rp500.000');
      }
      await expect(dialog.getByRole('button', { name: 'Tutup', exact: true })).toBeInViewport({ ratio: 1 });
      if (id === 'berita-horeg-kaca-getar') await page.screenshot({ path: `.tmp/cards-fact-dialog-${viewport.width}.png` });
      await dialog.getByRole('button', { name: 'Tutup', exact: true }).click();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
