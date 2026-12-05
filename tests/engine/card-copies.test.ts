import { describe, expect, it } from 'vitest';
import { applyGameAction, CARD_BY_ID, createGame, getGameView } from '../../packages/game/src/index.ts';
import type { CardCopy } from '../../packages/admin/src/types.ts';

const players = [{ id: 'a', name: 'Ayu', character: 0 }, { id: 'b', name: 'Bima', character: 1 }];
const original = CARD_BY_ID['main-dukun'];
const copy: CardCopy = {
  title: 'Konsultan Nasib Warga', text: 'Jasa ramalan antrean daring, hasil tetap ditentukan dadu.',
  tag: 'Cerita warga', icon: original.icon, sourceNote: original.sourceNote,
};

describe('published card copy snapshots', () => {
  it('freezes the published text for each match without changing rules or deck composition', () => {
    const copies = { [original.id]: { ...copy } };
    const state = createGame(players, () => 0, copies);
    copies[original.id].title = 'Versi berikutnya';
    expect(state.cardCopies?.[original.id]?.title).toBe(copy.title);
    expect(getGameView(state, 'a').cardCopies).toEqual({ [original.id]: copy });
    expect(state.decks).toEqual(createGame(players, () => 0).decks);
    const view = getGameView(state, 'a');
    view.cardCopies![original.id].title = 'Perubahan lokal';
    expect(state.cardCopies?.[original.id]?.title).toBe(copy.title);
  });

  it('uses the match copy in draw messages and keeps original hold effects', () => {
    let state = createGame(players, () => 0, { [original.id]: copy });
    state.players[0].position = 9;
    state.decks.takdir = [original.id];
    let rolls = 0;
    state = applyGameAction(state, 'a', { type: 'roll' }, () => rolls++ ? 0.2 : 0);
    state = applyGameAction(state, 'a', { type: 'confirm_dice' }, () => 0);
    expect(state.log.some(entry => entry.text.includes(copy.title))).toBe(true);
    expect(state.players[0].hand).toContain(original.id);
    expect(CARD_BY_ID[original.id].title).toBe(original.title);
  });

  it('does not accept rule fields through an editorial copy', () => {
    const forged = { ...copy, effects: [{ type: 'gain', amount: 999999999 }], deck: 'musibah' };
    const state = createGame(players, () => 0, { [original.id]: forged });
    expect(Object.keys(state.cardCopies![original.id]).sort()).toEqual(['icon', 'sourceNote', 'tag', 'text', 'title']);
    expect(state.decks.takdir).toContain(original.id);
  });

  it('gives older persisted matches their original text after publication changes', () => {
    const state = createGame(players, () => 0);
    delete state.cardCopies;
    expect(getGameView(state, 'a').cardCopies).toEqual({});
  });
});
