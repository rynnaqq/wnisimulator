import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { CARDS, CARD_BY_ID, NEWS_SOURCES, TILE_BY_ID } from '../../packages/content/src/index.ts';
import { applyGameAction, createGame } from '../../packages/game/src/index.ts';
import type { Effect } from '../../packages/game/src/types.ts';

const allowedEffects = new Set(['gain', 'pay', 'pay_percent', 'move', 'skip', 'hold', 'reverse', 'build_ban', 'seize', 'steal', 'free_build', 'remove_house', 'swap_positions', 'swap_player', 'bekasi', 'choice', 'roll']);
const seeds = [{ id: 'a', name: 'Ani', character: 0 }, { id: 'b', name: 'Budi', character: 1 }, { id: 'c', name: 'Citra', character: 2 }];

describe('news-inspired card catalogue', () => {
  it('deals 145 distinct cards per deck, keeping all opportunities in Takdir', () => {
    expect(new Set(CARDS.map(card => card.id)).size).toBe(290);
    expect(new Set(CARDS.map(card => card.title)).size).toBe(290);
    for (const deck of ['takdir', 'musibah']) {
      const cards = CARDS.filter(card => card.deck === deck);
      expect(cards).toHaveLength(145);
      expect(cards.filter(card => card.sentiment === 'negative')).toHaveLength(deck === 'takdir' ? 58 : 145);
      expect(cards.filter(card => card.sentiment === 'positive')).toHaveLength(deck === 'takdir' ? 87 : 0);
    }
  });

  it('links every newly written scenario to a dated, resolvable bibliography entry', () => {
    const additions = CARDS.filter(card => card.id.startsWith('berita-'));
    expect(additions).toHaveLength(217);
    for (const card of additions) {
      expect(card.newsSourceIds?.length, card.id).toBeGreaterThan(0);
      expect(card.source).toBe('original');
      for (const id of card.newsSourceIds ?? []) {
        const source = NEWS_SOURCES[id];
        expect(source, id).toBeDefined();
        expect(new URL(source.url).protocol).toBe('https:');
        expect(source.publishedAt).toMatch(/^20\d{2}-\d{2}-\d{2}$/);
        expect(source.publishedAt <= '2026-10-21').toBe(true);
        expect(source.title.length).toBeGreaterThan(8);
        expect(source.outlet.length).toBeGreaterThan(1);
      }
    }
  });

  it('keeps each 2025 viral scene tied to the specific report that supports its theme', () => {
    const expectedSources: Record<string, string> = {
      'pagar-jalur-perahu': 'kkp-pagar-laut-2025',
      'minyak-label-penuh': 'kemendag-minyakita-2025',
      'coretax-putar': 'djp-coretax-2025',
      'lpg-antrian-sore': 'esdm-lpg-2025',
      'horeg-kaca-getar': 'mui-sound-horeg-2025',
      'bendera-komplek': 'antara-one-piece-2025',
      'video-panggilan': 'ojk-ai-scam-2025',
      'qris-jepang': 'bi-qris-jepang-2025',
      'terumbu-dijaga': 'setkab-raja-ampat-2025',
      'padel-komunitas': 'rri-padel-2025',
      'pagar-ombak': 'kkp-pagar-laut-2025',
      'belanja-ulang-minyak': 'kemendag-minyakita-2025',
      'kode-otorisasi': 'djp-coretax-2025',
      'subpangkalan-jauh': 'esdm-lpg-2025',
      'volume-kampung': 'mui-sound-horeg-2025',
      'stiker-bajak-laut': 'antara-one-piece-2025',
      'suara-ibu-palsu': 'ojk-ai-scam-2025',
      'qris-haneda': 'bi-qris-jepang-2025',
      'patroli-terumbu': 'setkab-raja-ampat-2025',
      'komunitas-padel': 'rri-padel-2025',
    };

    for (const [suffix, sourceId] of Object.entries(expectedSources)) {
      const card = CARD_BY_ID[`berita-${suffix}`];
      expect(card, suffix).toBeDefined();
      expect(card.newsSourceIds, suffix).toEqual([sourceId]);
      expect(card.sourceNote, suffix).toMatch(/Efek permainan/);
    }
  });

  it('preserves the 220 existing IDs, polarity, STOP status, and mechanical branches', () => {
    const newIds = new Set(['berita-pagar-jalur-perahu', 'berita-minyak-label-penuh', 'berita-coretax-putar', 'berita-lpg-antrian-sore', 'berita-horeg-kaca-getar', 'berita-bendera-komplek', 'berita-video-panggilan', 'berita-qris-jepang', 'berita-terumbu-dijaga', 'berita-padel-komunitas', 'berita-pagar-ombak', 'berita-belanja-ulang-minyak', 'berita-kode-otorisasi', 'berita-subpangkalan-jauh', 'berita-volume-kampung', 'berita-stiker-bajak-laut', 'berita-suara-ibu-palsu', 'berita-qris-haneda', 'berita-patroli-terumbu', 'berita-komunitas-padel', 'baru-poin-mypertamina', 'baru-spbu-rest-area', 'baru-tangki-penuh-pertamax', 'baru-spbu-angkut-bensin', 'baru-razzia-jeriken', 'baru-kehabisan-bensin', 'baru-qr-mypertamina', 'baru-isu-oplosan', 'baru-antrean-solar', 'baru-pertalite-habis']);
    const originalIds = CARDS.filter(card => !newIds.has(card.id) && !card.id.startsWith('berita-program-') && !card.id.startsWith('berita-karhutla-'));
    expect(originalIds).toHaveLength(220);
    const rules = originalIds.map(({ id, sentiment, stop, effects }) => ({ id, sentiment, stop, effects })).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    // Deck assignments are checked separately; every resolved branch retains its original mechanics.
    const canonical = JSON.stringify(rules, (key, value) => ['text', 'label', 'description'].includes(key) ? undefined : value);
    expect(createHash('sha256').update(canonical).digest('hex')).toBe('1168a241b1cfb0d54065276ec0a9042e81e85c67fed6ae42dda0668bfbe0038f');
  });

  it.each([
    ['berita-rantai-dingin', 'bgn-keamanan-pangan-2025'],
    ['berita-nik-beasiswa', 'isbi-kip-2026'],
    ['berita-hasil-skrining', 'kemkes-ckg-2026'],
    ['berita-arsip-terkunci', 'komdigi-pdns-2024'],
    ['berita-jahit-kolektif', 'antara-garmen-2026'],
    ['berita-tap-transport', 'bi-qris-tap-2025'],
    ['berita-arsip-warga-rapi', 'ombudsman-laporan-2024'],
  ] as const)('shows the relevant reference on %s without unrelated group references', (cardId, sourceId) => {
    expect(CARD_BY_ID[cardId].newsSourceIds).toEqual([sourceId]);
  });

  it('contains only supported effects, valid destinations, and exhaustive non-overlapping dice branches', () => {
    function verify(effects: Effect[]) {
      for (const effect of effects) {
        expect(allowedEffects.has(effect.type), effect.type).toBe(true);
        if (effect.type === 'pay' || effect.type === 'gain') expect(effect.amount).toBeGreaterThan(0);
        if (effect.type === 'pay_percent') expect(effect.percent).toBeGreaterThan(0);
        if (effect.type === 'move') expect(effect.target === 'nearest_toll' || !!TILE_BY_ID[effect.target]).toBe(true);
        if (effect.type === 'roll') {
          expect(effect.outcomes.flatMap(outcome => outcome.values).sort()).toEqual([1, 2, 3, 4, 5, 6]);
          effect.outcomes.forEach(outcome => verify(outcome.effects));
        }
        if (effect.type === 'choice') {
          expect(effect.options.length).toBeGreaterThan(1);
          expect(new Set(effect.options.map(option => option.id)).size).toBe(effect.options.length);
          effect.options.forEach(option => verify(option.effects));
        }
      }
    }
    CARDS.forEach(card => verify(card.effects));
  });

  it('resolves every card through actual legal decisions without stalling a three-player game', () => {
    for (const card of CARDS) {
      let state = createGame(seeds, () => 0.4);
      state.players[0].position = card.deck === 'takdir' ? 9 : 4;
      state.decks[card.deck] = [card.id];
      let diceCalls = 0;
      const rng = () => diceCalls++ === 1 ? 0.2 : 0;
      state = applyGameAction(state, 'a', { type: 'roll' }, rng);
      state = applyGameAction(state, 'a', { type: 'confirm_dice' }, rng);
      for (let steps = 0; steps < 40 && state.turnIndex === 0 && state.status === 'playing'; steps += 1) {
        expect(state.decision.options.some(option => option.action.type === 'end_turn'), card.id).toBe(false);
        const option = state.decision.options[0];
        expect(option, card.id).toBeDefined();
        state = applyGameAction(state, state.decision.playerId, option.action, rng);
      }
      expect(state.turnIndex !== 0 || state.status === 'finished', card.id).toBe(true);
      expect(state.decision.options.some(option => option.action.type === 'end_turn'), card.id).toBe(false);
      expect(CARD_BY_ID[card.id]).toBe(card);
    }
  });
});
