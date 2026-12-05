import { test, expect } from '@playwright/test';
import { CARD_BY_ID } from '../../packages/game/src/index';
import { mockSupabase } from './harness';
import { feedbackFixture, loginFeedback, movementRoll } from './feedback-fixture';

test('a legacy Musibah pile skips a reassigned reward and reveals only the adverse card on a phone', async ({ context, page }) => {
  const fixture = feedbackFixture();
  let startingCash = 0;
  fixture.setup(state => {
    state.players[0].position = 4;
    startingCash = state.players[0].cash;
    state.decks.takdir = [];
    state.decks.musibah = ['berita-dana-kembali', 'baru-berkas'];
  });
  await mockSupabase(context, fixture.execute);
  await page.setViewportSize({ width: 390, height: 844 });
  await loginFeedback(page);

  await movementRoll(page);

  const reveal = page.getByTestId('card-reveal');
  await expect(reveal).toHaveCount(1);
  await expect(reveal).toHaveAttribute('data-card-id', 'baru-berkas');
  await expect(page.getByRole('dialog').getByRole('heading', { name: CARD_BY_ID['baru-berkas'].title, exact: true })).toBeVisible();
  expect(fixture.game.players[0].cash).toBe(startingCash - 300_000);
  expect(fixture.game.events?.filter(event => event.kind === 'card_drawn').map(event => event.cardId)).toEqual(['baru-berkas']);
  expect(fixture.game.decks.takdir).toEqual(['berita-dana-kembali']);
  expect(fixture.game.decks.musibah).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: '.tmp/deck-routing-musibah-phone.png', fullPage: true });
});

test('the reassigned reward is drawable from Takdir and grants Rp750.000 on desktop', async ({ context, page }) => {
  const fixture = feedbackFixture();
  let startingCash = 0;
  fixture.setup(state => {
    state.players[0].position = 9;
    startingCash = state.players[0].cash;
    state.decks.takdir = ['berita-dana-kembali'];
  });
  await mockSupabase(context, fixture.execute);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await loginFeedback(page);

  await movementRoll(page);

  const reveal = page.getByTestId('card-reveal');
  await expect(reveal).toHaveCount(1);
  await expect(reveal).toHaveAttribute('data-card-id', 'berita-dana-kembali');
  await expect(page.getByRole('dialog').getByRole('heading', { name: CARD_BY_ID['berita-dana-kembali'].title, exact: true })).toBeVisible();
  expect(fixture.game.players[0].cash).toBe(startingCash + 750_000);
  expect(fixture.game.events?.filter(event => event.kind === 'card_drawn').map(event => event.cardId)).toEqual(['berita-dana-kembali']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: '.tmp/deck-routing-takdir-desktop.png', fullPage: true });
});
