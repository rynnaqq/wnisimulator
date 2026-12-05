import { CARDS } from '../../packages/game/src/index';
import { test, expect, type Browser, type Page } from '@playwright/test';

async function join(page: Page, name: string, code?: string) {
  await page.goto(code ? `/?room=${code}` : '/');
  await page.getByTestId('nickname').fill(name);
  await page.getByRole('button', { name: code ? 'Gabung permainan' : 'Buat ruang privat', exact: true }).click();
  await expect(page.getByTestId('room-code')).toBeVisible();
  return (await page.getByTestId('room-code').textContent())!;
}

test('three friends synchronize, resume, reach rankings, and reopen their room', async ({ browser }) => {
  const contexts = await Promise.all([0, 1, 2].map(() => browser.newContext()));
  try {
    const pages = await Promise.all(contexts.map(c => c.newPage()));
    const code = await join(pages[0], 'Ayu');
    await join(pages[1], 'Bima', code);
    await join(pages[2], 'Citra', code);
    for (const page of pages) await page.getByRole('button', { name: 'Siap main', exact: true }).click();
    await pages[0].getByRole('button', { name: 'Mulai permainan', exact: true }).click();
    for (const page of pages) await expect(page.getByTestId('turn-panel')).toBeVisible();
    await expect(pages[0].locator('[data-action="roll"]')).toBeVisible();
    await expect(pages[1].locator('[data-action="roll"]')).toHaveCount(0);
    await pages[0].locator('[data-action="roll"]').click();
    await expect(pages[0].getByTestId('dice-confirm')).toBeVisible();
    const dice = await pages[0].locator('.center-live .die').evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-label')));
    await expect.poll(() => pages[1].locator('.center-live .die').evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-label')))).toEqual(dice);
    await pages[0].reload();
    await expect(pages[0].getByTestId('dice-confirm')).toBeVisible();
    await expect(pages[0].locator('.header-avatar')).toBeVisible();
    await expect(pages[0].getByTestId('room-code')).toHaveText(code);
    await pages[0].getByTestId('dice-confirm').click();
    // Resolve whatever the server rolled without assuming a particular board outcome.
    for (let i = 0; i < 50; i++) {
      if (await pages[1].locator('[data-action="roll"]').count()) break;
      const button = pages[0].locator('.decision-options button[data-action]').first();
      if (await button.count()) { await expect(button).toBeEnabled(); await button.click(); }
      else await pages[0].waitForTimeout(100);
    }
    await expect(pages[1].locator('[data-action="roll"]')).toBeVisible();
    for (const page of pages) await expect(page.getByTestId('turn-counter')).toHaveText('Giliran 2');
    for (const departing of [pages[2], pages[1]]) {
      await departing.getByRole('button', { name: 'Keluar ruang', exact: true }).click();
      await departing.getByRole('button', { name: 'Ya, keluar', exact: true }).click();
      await expect(departing.getByTestId('nickname')).toBeVisible();
      await expect(departing.getByTestId('room-code')).toHaveCount(0);
    }
    await expect(pages[0].getByTestId('victory-popup')).toBeVisible();
    await expect(pages[0].getByTestId('winner-name')).toHaveText('Ayu');
    await pages[0].getByRole('button', { name: 'Lihat hasil pertandingan', exact: true }).click();
    await expect(pages[0].getByRole('heading', { name: 'Negara tetap juara 1.' })).toBeVisible();
    await expect(pages[0].locator('.results-rankings li')).toHaveCount(4);
    await expect(pages[0].locator('.results-rankings li').nth(1)).toContainText('Ayu');
    await pages[0].getByRole('button', { name: 'Buka meja lagi', exact: true }).click();
    await expect(pages[0].getByRole('heading', { name: 'Warga mulai kumpul.' })).toBeVisible();
    await expect(pages[0].getByTestId('room-code')).toHaveText(code);
    await join(pages[1], 'Bima', code);
    await expect(pages[0].locator('.lobby-players .player-row')).toHaveCount(2);
  } finally { await Promise.all(contexts.map(c => c.close())); }
});

test('five-player room enforces capacity, broadcasts dice, and allows host abandonment', async ({ browser }) => {
  test.setTimeout(90000);
  const contexts = await Promise.all(Array.from({ length: 6 }, () => browser.newContext()));
  try {
    const pages = await Promise.all(contexts.map(c => c.newPage()));
    const code = await join(pages[0], 'Danu');
    await Promise.all(['Eka', 'Fajar', 'Gita', 'Hana'].map((name, index) => join(pages[index + 1], name, code)));
    await pages[5].goto(`/?room=${code}`);
    await pages[5].getByTestId('nickname').fill('Keenam');
    await pages[5].getByRole('button', { name: 'Gabung permainan', exact: true }).click();
    await expect(pages[5].getByRole('alert')).toContainText('penuh');
    for (const page of pages.slice(0, 5)) await page.getByRole('button', { name: 'Siap main', exact: true }).click();
    await pages[0].getByRole('button', { name: 'Mulai permainan', exact: true }).click();
    for (const page of pages.slice(0, 5)) await expect(page.locator('.game-players .player-row')).toHaveCount(5);
    await pages[0].locator('[data-action="roll"]').click();
    await expect(pages[0].getByTestId('dice-confirm')).toBeVisible();
    const dice = await pages[0].locator('.center-live .die').evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-label')));
    for (const page of pages.slice(1, 5)) await expect.poll(() => page.locator('.center-live .die').evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-label')))).toEqual(dice);
    await pages[0].getByRole('button', { name: 'Akhiri meja', exact: true }).click();
    await pages[0].getByRole('button', { name: 'Ya, akhiri meja', exact: true }).click();
    for (const page of pages.slice(0, 5)) await expect(page.getByRole('heading', { name: 'Meja sudah ditutup.' })).toBeVisible();
  } finally { await Promise.all(contexts.map(c => c.close())); }
});

test('card library searches complete cards and native dialogs return keyboard focus', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Kartu kehidupan', exact: true }).click();
  await expect(page.locator('.library-card')).toHaveCount(CARDS.length);
  await page.getByRole('searchbox', { name: 'Cari kartu' }).fill('Pesanan Beruntun');
  await expect(page.locator('.library-card')).toHaveCount(1);
  await page.locator('.library-card').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog').locator('.effect-choices')).toBeVisible();
  await expect(page.getByRole('dialog').locator('.roll-outcome')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.library-card')).toBeFocused();
});

test('phone can inspect the board, reach room controls, and browse cards without page overflow', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const page = await context.newPage();
  try {
    await page.goto('/');
    await expect(page.locator('.board')).toBeVisible();
    await page.getByRole('button', { name: /^Jakarta, harga/ }).click();
    await expect(page.getByRole('dialog')).toContainText('Rp4.000.000');
    await page.getByRole('button', { name: 'Kembali ke papan', exact: true }).click();
    await page.getByTestId('nickname').fill('Dewi');
    await expect(page.getByRole('button', { name: 'Buat ruang privat', exact: true })).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.getByRole('button', { name: 'Kartu kehidupan', exact: true }).click();
    await expect(page.locator('.library-card')).toHaveCount(CARDS.length);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.getByRole('button', { name: 'Cara main', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Menjadi warga/ })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  } finally { await context.close(); }
});

test('desktop and mobile visual captures have no runtime errors', async ({ browser }) => {
  for (const viewport of [{ width: 1440, height: 1050 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Buat ruang privat', exact: true })).toBeEnabled();
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('.city-art img')).toHaveJSProperty('complete', true);
    await page.screenshot({ path: `.tmp/home-${viewport.width}.png`, fullPage: true });
    await page.getByRole('button', { name: 'Kartu kehidupan', exact: true }).click();
    await page.screenshot({ path: `.tmp/cards-${viewport.width}.png`, fullPage: false });
    expect(errors).toEqual([]);
    await context.close();
  }
});
