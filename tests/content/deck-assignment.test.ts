import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CARDS, CARD_BY_ID } from '../../packages/content/src/index.ts';
import type { Effect } from '../../packages/game/src/types.ts';

function branches(effects: Effect[]): Effect[] {
  return effects.flatMap(effect => [effect, ...(effect.type === 'roll' ? effect.outcomes.flatMap(outcome => branches(outcome.effects)) : effect.type === 'choice' ? effect.options.flatMap(option => branches(option.effects)) : [])]);
}

describe('Takdir and Musibah assignment', () => {
  it('reserves all reachable cash rewards for Takdir, including choices and dice outcomes', () => {
    for (const card of CARDS.filter(card => branches(card.effects).some(effect => effect.type === 'gain'))) expect(card.deck, card.id).toBe('takdir');
  });

  it('never gives beneficial cards through Musibah', () => {
    const beneficial = new Set(['gain', 'free_build', 'hold', 'steal']);
    for (const card of CARDS.filter(card => card.deck === 'musibah')) {
      expect(card.sentiment, card.id).toBe('negative');
      expect(branches(card.effects).some(effect => beneficial.has(effect.type)), card.id).toBe(false);
    }
  });

  it('keeps cash charges available in both decks', () => {
    for (const deck of ['takdir', 'musibah']) expect(CARDS.some(card => card.deck === deck && branches(card.effects).some(effect => effect.type === 'pay' || effect.type === 'pay_percent'))).toBe(true);
  });

  it('retains 145 distinct cards per deck and the overall 70/30 collection', () => {
    expect(CARDS).toHaveLength(290);
    expect(new Set(CARDS.map(card => card.id)).size).toBe(290);
    const takdir = CARDS.filter(card => card.deck === 'takdir'), musibah = CARDS.filter(card => card.deck === 'musibah');
    expect(takdir).toHaveLength(145);
    expect(musibah).toHaveLength(145);
    expect(takdir.filter(card => card.sentiment === 'positive')).toHaveLength(87);
    expect(takdir.filter(card => card.sentiment === 'negative')).toHaveLength(58);
    expect(musibah.every(card => card.sentiment === 'negative')).toBe(true);
  });

  it('classifies recovered funds and free repairs as Takdir, with financial setbacks in Musibah', () => {
    expect(CARD_BY_ID['berita-dana-kembali'].deck).toBe('takdir');
    expect(CARD_BY_ID['berita-rumah-pulih'].deck).toBe('takdir');
    expect(CARD_BY_ID['berita-program-ckg-rutin'].deck).toBe('takdir');
    expect(CARD_BY_ID['berita-stempel-pindah'].deck).toBe('musibah');
  });

  it('preserves every effect, amount, branch, polarity and STOP status while changing deck assignments', () => {
    const rules = CARDS.map(({ id, sentiment, stop, effects }) => ({ id, sentiment, stop, effects })).sort((a, b) => a.id.localeCompare(b.id));
    const canonical = JSON.stringify(rules, (key, value) => ['text', 'label', 'description'].includes(key) ? undefined : value);
    expect(createHash('sha256').update(canonical).digest('hex')).toBe('90087004da89e162ed8972605534dcc96cdeb22d49bae89fe93d7e7a028e7ad8');
  });
});
