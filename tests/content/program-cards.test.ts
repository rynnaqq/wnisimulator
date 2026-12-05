import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { CARDS, CARD_BY_ID, NEWS_SOURCES } from '../../packages/content/src/index.ts';
import { PROGRAM_CARDS } from '../../packages/content/src/program-cards.ts';
import { applyGameAction, createGame as createFreshGame } from '../../packages/game/src/index.ts';
import type { GameState } from '../../packages/game/src/types.ts';

const seeds = [{ id: 'a', name: 'Ani', character: 0 }, { id: 'b', name: 'Budi', character: 1 }, { id: 'c', name: 'Citra', character: 2 }];
// Program-card mechanics retain their intentional Rp10m fixture so exact deltas
// remain readable; fresh starts have dedicated Rp20m coverage.
const createGame = (...args: Parameters<typeof createFreshGame>) => {
  const state = createFreshGame(...args);
  state.players.forEach((player) => { player.cash = 10_000_000; });
  return state;
};
function draw(cardId: string): GameState {
  const card = CARD_BY_ID[cardId];
  let state = createGame(seeds, () => .4);
  state.players[0].position = card.deck === 'takdir' ? 9 : 4;
  state.decks[card.deck] = [cardId];
  let index = 0;
  state = applyGameAction(state, 'a', { type: 'roll' }, () => [0, .2][index++]);
  return applyGameAction(state, 'a', { type: 'confirm_dice' });
}

describe('program and forest-fire scenarios', () => {
  it('keeps forty sourced stories, with opportunities in Takdir and setbacks in both decks', () => {
    expect(PROGRAM_CARDS).toHaveLength(40);
    for (const deck of ['takdir', 'musibah']) {
      const cards = PROGRAM_CARDS.filter(card => card.deck === deck);
      expect(cards.filter(card => card.sentiment === 'negative')).toHaveLength(14);
      expect(cards.filter(card => card.sentiment === 'positive')).toHaveLength(deck === 'takdir' ? 12 : 0);
      for (const tag of ['KOPDES', 'MBG', 'Cek Kesehatan Gratis', 'Sekolah Rakyat', 'Karhutla']) {
        expect(cards.some(card => card.tag === tag && card.sentiment === 'negative'), `${deck}: ${tag}`).toBe(true);
        expect(cards.some(card => card.tag === tag && card.sentiment === 'positive'), `${deck}: ${tag}`).toBe(deck === 'takdir');
      }
    }
    const sources = new Set(PROGRAM_CARDS.flatMap(card => card.newsSourceIds ?? []));
    expect(sources.size).toBe(13);
    for (const card of PROGRAM_CARDS) {
      expect(CARD_BY_ID[card.id]).toBe(card);
      expect(card.sourceNote).toMatch(/Efek permainan/);
      expect(card.newsSourceIds?.length).toBeGreaterThan(0);
      for (const id of card.newsSourceIds ?? []) {
        const source = NEWS_SOURCES[id];
        expect(new URL(source.url).hostname).toMatch(/(^|\.)go\.id$/);
        expect(source.publishedAt <= '2026-10-21').toBe(true);
      }
    }
  });

  it('preserves all 240 existing mechanical definitions, including STOP and dice branches', () => {
    const pertaminaIds = new Set(['baru-poin-mypertamina', 'baru-spbu-rest-area', 'baru-tangki-penuh-pertamax', 'baru-spbu-angkut-bensin', 'baru-razzia-jeriken', 'baru-kehabisan-bensin', 'baru-qr-mypertamina', 'baru-isu-oplosan', 'baru-antrean-solar', 'baru-pertalite-habis']);
    const newIds = new Set([...PROGRAM_CARDS.map(card => card.id), ...pertaminaIds]);
    const existing = CARDS.filter(card => !newIds.has(card.id));
    expect(existing).toHaveLength(240);
    const rules = existing.map(({ id, sentiment, stop, effects }) => ({ id, sentiment, stop, effects })).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    const canonical = JSON.stringify(rules, (key, value) => ['text', 'label', 'description'].includes(key) ? undefined : value);
    expect(createHash('sha256').update(canonical).digest('hex')).toBe('045cc7db03c53d42ac8f5a5a30df232073feeee6fab6da381c977280f04eec90');
  });

  it.each([
    ['berita-program-kopdes-modal', [650_000, 650_000, 350_000, 350_000, 150_000, 150_000]],
    ['berita-program-mbg-suhu', [800_000, 800_000, 450_000, 450_000, 200_000, 200_000]],
    ['berita-karhutla-gambut-kering', [900_000, 900_000, 550_000, 550_000, 250_000, 250_000]],
    ['berita-program-kopdes-stok', [700_000, 700_000, 400_000, 400_000, 150_000, 150_000]],
    ['berita-program-mbg-rute', [850_000, 850_000, 500_000, 500_000, 200_000, 200_000]],
    ['berita-karhutla-pompa', [900_000, 900_000, 500_000, 500_000, 200_000, 200_000]],
  ] as const)('resolves all six advertised die faces of %s exactly once', (cardId, costs) => {
    for (let face = 1; face <= 6; face++) {
      const cost = costs[face - 1];
      const state = applyGameAction(draw(cardId), 'a', { type: 'effect_roll' }, () => (face - .5) / 6);
      expect(state.players.map(player => player.cash)).toEqual([10_000_000 - cost, 10_000_000, 10_000_000]);
      expect(state.stateCash).toBe(cost);
      expect(state.turnIndex).toBe(1);
      const feedback = state.events?.find(event => event.kind === 'dice_rolled' && event.context === 'card');
      expect(feedback?.kind === 'dice_rolled' ? feedback.outcome : '').toContain(`Bayar Rp${cost.toLocaleString('id-ID')} ke Negara`);
      expect(state.discards[CARD_BY_ID[cardId].deck].filter(id => id === cardId)).toHaveLength(1);
    }
  });

  it.each([
    ['berita-program-kopdes-ruko', 400_000], ['berita-program-mbg-pemasok', 450_000],
    ['berita-karhutla-awan-tiada', 450_000], ['berita-program-kopdes-potensi', 350_000],
    ['berita-program-mbg-sertifikat', 300_000], ['berita-karhutla-ronda-kering', 350_000],
  ] as const)('offers the actual expense or one future skipped turn on %s', (cardId, cost) => {
    for (const optionId of ['sekarang', 'tunggu']) {
      const state = applyGameAction(draw(cardId), 'a', { type: 'choose', optionId });
      expect(state.players[0].cash).toBe(10_000_000 - (optionId === 'sekarang' ? cost : 0));
      expect(state.players[0].skipTurns).toBe(optionId === 'tunggu' ? 1 : 0);
      expect(state.stateCash).toBe(optionId === 'sekarang' ? cost : 0);
      expect(state.decision.playerId).toBe('b');
    }
  });

  it.each(PROGRAM_CARDS.filter(card => card.effects.length === 1 && ['gain', 'pay'].includes(card.effects[0].type)).map(card => [card.id] as const))('makes the bank transfer advertised by %s once', cardId => {
    const card = CARD_BY_ID[cardId];
    const effect = card.effects[0];
    if (effect.type !== 'gain' && effect.type !== 'pay') throw new Error('Expected bank transfer');
    expect(card.text).toContain(`Rp${effect.amount.toLocaleString('id-ID')}`);
    expect(card.text).toContain('Negara');
    const delta = effect.type === 'gain' ? effect.amount : -effect.amount;
    const state = draw(cardId);
    expect(state.players.map(player => player.cash)).toEqual([10_000_000 + delta, 10_000_000, 10_000_000]);
    expect(state.stateCash).toBe(-delta);
    expect(state.turnIndex).toBe(1);
    expect(state.discards[card.deck].filter(id => id === cardId)).toHaveLength(1);
  });
});
