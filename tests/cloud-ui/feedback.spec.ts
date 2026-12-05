import { test, expect } from '@playwright/test';
import { CARD_BY_ID } from '../../packages/game/src/index';
import { displayUsernames, ids, mockSupabase } from './harness';
import { feedbackFixture, loginFeedback, movementRoll } from './feedback-fixture';

for (const scenario of [
  { deck: 'takdir' as const, position: 9, cardId: 'berita-karhutla-gambut-kering', width: 390, height: 844, outcome: 'Hasil permainan: Bayar Rp250.000 ke Negara.' },
  { deck: 'musibah' as const, position: 4, cardId: 'berita-investasi-logo', width: 1440, height: 1000, outcome: 'Hasil permainan: Bayar Rp200.000 ke Negara.' },
]) {
  test(`${scenario.deck} popup reveals the card and keeps its actual die result after the turn advances`, async ({ context, page }) => {
    const fixture = feedbackFixture();
    fixture.setup(state => { state.players[0].position = scenario.position; state.decks[scenario.deck] = [scenario.cardId]; });
    await mockSupabase(context, fixture.execute);
    await page.setViewportSize({ width: scenario.width, height: scenario.height });
    await loginFeedback(page);
    await movementRoll(page);
    const card = page.getByTestId('card-reveal');
    await expect(card).toBeVisible();
    await expect(page.getByRole('dialog').getByRole('heading', { name: CARD_BY_ID[scenario.cardId].title, exact: true })).toBeVisible();
    await card.locator('[data-action="effect_roll"]').click();
    const result = page.getByTestId('card-dice-result');
    await expect(result).toBeVisible();
    await expect(result.getByTestId('event-dice-value')).toHaveText('5');
    await expect(result).toContainText(scenario.outcome);
    expect(fixture.game.turn).toBe(2);
    expect(fixture.game.dice).toEqual([]);
    await page.waitForTimeout(1200);
    await expect(result).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `.tmp/feedback-${scenario.deck}-result.png` });
    await result.getByRole('button', { name: 'Mengerti', exact: true }).click();
    await expect(result).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('room-code')).toBeVisible();
    await expect(page.getByTestId('card-reveal')).toHaveCount(0);
    await expect(page.getByTestId('card-dice-result')).toHaveCount(0);
  });
}

for (const scenario of [
  { deck: 'musibah' as const, position: 3, cardId: 'berita-investasi-logo', width: 390, height: 844 },
  { deck: 'takdir' as const, position: 8, cardId: 'berita-karhutla-gambut-kering', width: 1440, height: 1000 },
]) {
test(`doubles landing on ${scenario.deck} shows one card and its real die result without a second draw`, async ({ context, page }) => {
  const fixture = feedbackFixture([.2, .2, .8]);
  fixture.setup(state => {
    state.players[0].position = scenario.position;
    state.decks.takdir = scenario.deck === 'takdir' ? [scenario.cardId, 'doa-orang-tua'] : ['doa-orang-tua'];
    if (scenario.deck === 'musibah') state.decks.musibah = [scenario.cardId];
  });
  await mockSupabase(context, fixture.execute);
  await page.setViewportSize({ width: scenario.width, height: scenario.height });
  await loginFeedback(page);
  await movementRoll(page);
  await expect(page.getByRole('dialog').getByRole('heading', { name: CARD_BY_ID[scenario.cardId].title, exact: true })).toBeVisible();
  await page.getByTestId('card-reveal').locator('[data-action="effect_roll"]').click();
  const result = page.getByTestId('card-dice-result');
  await expect(result.getByTestId('event-dice-value')).toHaveText('5');
  expect(fixture.game.lastCard?.cardId).toBe(scenario.cardId);
  expect(fixture.game.events?.filter(event => event.kind === 'card_drawn').map(event => event.cardId)).toEqual([scenario.cardId]);
  expect(fixture.game.decks.takdir).toEqual(['doa-orang-tua']);
  expect(fixture.game.players[0].hand).not.toContain('doa-orang-tua');
  expect(fixture.game.turn).toBe(2);
  await expect(result).toContainText(CARD_BY_ID[scenario.cardId].title);
  await result.getByRole('button', { name: 'Mengerti', exact: true }).click();
  await expect(page.getByTestId('card-reveal')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('room-code')).toHaveText('POP234');
  await expect(page.getByTestId('card-reveal')).toHaveCount(0);
  await expect(page.getByTestId('card-dice-result')).toHaveCount(0);
});
}

test('newly acquired held cards get a popup while retaining automatic turn completion', async ({ context, page }) => {
  const fixture = feedbackFixture();
  fixture.setup(state => { state.players[0].position = 9; state.decks.takdir = ['main-dukun']; });
  await mockSupabase(context, fixture.execute);
  await page.setViewportSize({ width: 360, height: 740 });
  await loginFeedback(page);
  await movementRoll(page);
  await expect(page.getByRole('dialog').getByRole('heading', { name: CARD_BY_ID['main-dukun'].title, exact: true })).toBeVisible();
  expect(fixture.game.turn).toBe(2);
  expect(fixture.game.players[0].hand).toContain('main-dukun');
  await page.getByTestId('card-reveal').getByRole('button', { name: 'Kembali ke papan', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Akhiri giliran', exact: true })).toHaveCount(0);
});

test('a doubles landing stores only its held card and opens no second card popup', async ({ context, page }) => {
  const fixture = feedbackFixture([.2, .2, .8]);
  fixture.setup(state => { state.players[0].position = 8; state.decks.takdir = ['main-dukun', 'doa-orang-tua']; });
  await mockSupabase(context, fixture.execute);
  await page.setViewportSize({ width: 360, height: 740 });
  await loginFeedback(page);
  await movementRoll(page);
  const card = page.getByTestId('card-reveal');
  await expect(card).toHaveAttribute('data-card-id', 'main-dukun');
  expect(fixture.game.players[0].hand).toEqual(['main-dukun']);
  expect(fixture.game.decks.takdir).toEqual(['doa-orang-tua']);
  expect(fixture.game.turn).toBe(2);
  await card.getByRole('button', { name: 'Kembali ke papan', exact: true }).click();
  await expect(card).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByTestId('room-code')).toHaveText('POP234');
  await expect(card).toHaveCount(0);
  expect(fixture.game.players[0].hand).toEqual(['main-dukun']);
});

for (const index of [0, 1]) {
  test(`finished game announces the real winner to ${index === 0 ? 'winner' : 'other players'} and dismisses once`, async ({ context, page }) => {
    const fixture = feedbackFixture();
    fixture.setup(state => {
      state.status = 'finished'; state.version = 42; state.winnerId = ids[0]; state.eliminated = [ids[2], ids[1]];
      state.players[1].status = 'bankrupt'; state.players[2].status = 'bankrupt';
      state.decision = { playerId: ids[0], kind: 'end', title: 'Permainan selesai', description: 'Warga terakhir bertahan.', options: [] };
    });
    await mockSupabase(context, fixture.execute);
    await page.setViewportSize({ width: index === 0 ? 1440 : 390, height: index === 0 ? 1000 : 844 });
    await loginFeedback(page, index);
    const victory = page.getByTestId('victory-popup');
    await expect(victory).toBeVisible();
    await expect(victory).toContainText(displayUsernames[0]);
    await expect(victory.getByTestId('winner-name')).toHaveText(displayUsernames[0]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `.tmp/victory-${index === 0 ? 'desktop' : 'phone'}.png` });
    await victory.getByRole('button', { name: 'Lihat hasil pertandingan', exact: true }).click();
    await expect(victory).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('room-code')).toBeVisible();
    await expect(victory).toHaveCount(0);
  });
}

test('a rejected card roll keeps the card readable and allows retry', async ({ context, page }) => {
  const fixture = feedbackFixture();
  fixture.setup(state => { state.players[0].position = 9; state.decks.takdir = ['berita-karhutla-gambut-kering']; });
  let reject = true;
  await mockSupabase(context, (actor, command) => {
    if (reject && command.event === 'game:action' && (command.payload as { action: { type: string } }).action.type === 'effect_roll') {
      reject = false;
      return Promise.resolve({ ok: false, error: 'Tindakan belum dapat dilakukan.' });
    }
    return fixture.execute(actor, command);
  });
  await loginFeedback(page);
  await movementRoll(page);
  const card = page.getByTestId('card-reveal');
  const roll = card.locator('[data-action="effect_roll"]');
  await roll.click();
  await expect(roll).toBeEnabled();
  await expect(card).toBeVisible();
  expect(fixture.game.turn).toBe(1);
  await roll.click();
  await expect(page.getByTestId('event-dice-value')).toHaveText('5');
});

test('all opponent events from one update are announced in order', async ({ context, page }) => {
  const fixture = feedbackFixture();
  await mockSupabase(context, fixture.execute);
  await loginFeedback(page);
  fixture.setup(state => {
    state.events = [
      { id: 1, turn: 1, playerId: ids[1], kind: 'dice_rolled', context: 'court', values: [6], outcome: 'Bebas dari tuntutan.' },
      { id: 2, turn: 1, playerId: ids[1], kind: 'card_drawn', cardId: 'main-dukun' },
    ];
    state.version += 1;
  });
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  const notice = page.getByTestId('table-event-notice');
  await expect(notice).toContainText('Dadu 6');
  await expect(notice).toContainText('1 kabar berikutnya');
  await page.getByRole('button', { name: 'Kartu kehidupan', exact: true }).click();
  await page.waitForTimeout(5800);
  await page.getByRole('button', { name: 'Meja bermain', exact: true }).click();
  await expect(notice).toContainText('Dadu 6');
  await notice.getByRole('button', { name: 'Tutup kabar warga' }).click();
  await expect(notice).toContainText('Main Dukun');
  await notice.getByRole('button', { name: 'Tutup kabar warga' }).click();
  await expect(notice).toHaveCount(0);
  await expect(page.getByTestId('card-reveal')).toHaveCount(0);
});

test('dismissing a submitted doubles landing card cannot skip its result or produce another card', async ({ context, page }) => {
  const fixture = feedbackFixture([.2, .2, .8]);
  fixture.setup(state => { state.players[0].position = 3; state.decks.musibah = ['berita-investasi-logo']; state.decks.takdir = ['doa-orang-tua']; });
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await mockSupabase(context, async (actor, command) => {
    if (command.event === 'game:action' && (command.payload as { action: { type: string } }).action.type === 'effect_roll') await pending;
    return fixture.execute(actor, command);
  });
  await loginFeedback(page);
  await movementRoll(page);
  const card = page.getByTestId('card-reveal');
  await card.locator('[data-action="effect_roll"]').click();
  await expect(card.getByRole('button', { name: 'Kembali ke papan', exact: true })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(card).toBeVisible();
  release();
  await expect(page.getByTestId('event-dice-value')).toHaveText('5');
  await page.getByRole('button', { name: 'Mengerti', exact: true }).click();
  await expect(page.getByTestId('card-reveal')).toHaveCount(0);
  expect(fixture.game.decks.takdir).toEqual(['doa-orang-tua']);
  expect(fixture.game.players[0].hand).not.toContain('doa-orang-tua');
  expect(fixture.game.turn).toBe(2);
});

test('reconnecting into an advanced rematch resets feedback even when game versions increase', async ({ context, page }) => {
  const fixture = feedbackFixture();
  fixture.setup(state => {
    state.matchId = 'match-before-disconnect'; state.version = 20;
    state.events = [{ id: 7, turn: 1, playerId: ids[1], kind: 'card_drawn', cardId: 'main-dukun' }];
  });
  await mockSupabase(context, fixture.execute);
  await loginFeedback(page);
  fixture.setup(state => {
    state.matchId = 'match-after-rematch'; state.version = 30;
    state.lastCard = { playerId: ids[0], cardId: 'berita-karhutla-gambut-kering' };
    state.events = [{ id: 1, turn: 1, playerId: ids[0], kind: 'card_drawn', cardId: 'berita-karhutla-gambut-kering' }];
    state.decision = { playerId: ids[0], kind: 'roll', title: 'Lempar dadu kartu', description: 'Lempar untuk menentukan akibat.', options: [{ id: 'roll', label: 'Lempar 1 dadu', action: { type: 'effect_roll' } }] };
  });
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByTestId('card-reveal')).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('heading', { name: CARD_BY_ID['berita-karhutla-gambut-kering'].title, exact: true })).toBeVisible();
});
