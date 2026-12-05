import { describe, expect, it } from 'vitest';
import { applyGameAction, createGame } from '../../packages/game/src/index.ts';
import type { GameState } from '../../packages/game/src/types.ts';

const seeds = [
  { id: 'a', name: 'Ani', character: 1 },
  { id: 'b', name: 'Budi', character: 2 },
];

const fixed = (...values: number[]) => {
  let index = 0;
  return () => values[index++] ?? 0;
};

const act = (state: GameState, playerId: string, type: string, rng = fixed(0), extra = {}) =>
  applyGameAction(state, playerId, { type, ...extra }, rng);

describe('one card per card-tile landing', () => {
  it('does not add a doubles Takdir after resolving a Musibah landing card', () => {
    let state = createGame(seeds, fixed(0));
    state.players[0].position = 5;
    state.decks.musibah = ['rupiah-melemah'];
    state.decks.takdir = ['main-dukun'];

    state = act(state, 'a', 'roll', fixed(0, 0));
    state = act(state, 'a', 'confirm_dice');
    state = act(state, 'a', 'effect_roll', fixed(0.9));

    expect(state.turn).toBe(2);
    expect(state.lastCard).toMatchObject({ cardId: 'rupiah-melemah', playerId: 'a', die: 6 });
    expect(state.decks.takdir).toEqual(['main-dukun']);
    expect(state.events?.filter((event) => event.kind === 'card_drawn')).toEqual([
      { id: 1, turn: 1, playerId: 'a', kind: 'card_drawn', cardId: 'rupiah-melemah' },
    ]);
  });

  it('finishes a pending pre-update doubles card without drawing another card', () => {
    let state = createGame(seeds, fixed(0));
    state.players[0].position = 5;
    state.decks.musibah = ['rupiah-melemah'];
    state.decks.takdir = ['main-dukun'];
    state = act(state, 'a', 'roll', fixed(0, 0));
    state = act(state, 'a', 'confirm_dice');
    delete state.events;

    state = act(state, 'a', 'effect_roll', fixed(0.9));

    expect(state.turn).toBe(2);
    expect(state.lastCard).toMatchObject({ cardId: 'rupiah-melemah', playerId: 'a', die: 6 });
    expect(state.decks.takdir).toEqual(['main-dukun']);
    expect(state.events).toEqual([
      { id: 1, turn: 1, playerId: 'a', kind: 'dice_rolled', context: 'card', values: [6], cardId: 'rupiah-melemah', outcome: 'Tetap di tempat. Bayar Rp100.000 ke Negara.' },
    ]);
  });

  it('finishes a doubles Takdir choice without drawing a second Takdir', () => {
    let state = createGame(seeds, fixed(0));
    state.decks.takdir = ['baterai-sekarat', 'main-dukun'];

    state = act(state, 'a', 'roll', fixed(0, 0));
    state = act(state, 'a', 'confirm_dice');
    expect(state.decision.kind).toBe('choice');
    state = act(state, 'a', 'choose', fixed(0), { optionId: 'aman' });

    expect(state.turn).toBe(2);
    expect(state.lastCard).toEqual({ cardId: 'baterai-sekarat', playerId: 'a' });
    expect(state.decks.takdir).toEqual(['main-dukun']);
    expect(state.discards.takdir).toEqual(['baterai-sekarat']);
  });

  it('settles legacy card debt before ending doubles without drawing another card', () => {
    let state = createGame(seeds, fixed(0));
    state.players[0].position = 5;
    state.players[0].cash = 0;
    state.properties.aceh.ownerId = 'a';
    state.decks.musibah = ['baru-berkas'];
    state.decks.takdir = ['main-dukun'];

    state = act(state, 'a', 'roll', fixed(0, 0));
    state = act(state, 'a', 'confirm_dice');
    expect(state.decision.kind).toBe('liquidate');
    expect(state.pendingDoubles).toBe(true);
    delete state.events;
    state = act(state, 'a', 'liquidate_property', fixed(0), { tileId: 'aceh' });

    expect(state.turn).toBe(2);
    expect(state.debt).toBeNull();
    expect(state.lastCard).toEqual({ cardId: 'baru-berkas', playerId: 'a' });
    expect(state.decks.takdir).toEqual(['main-dukun']);
  });

  it('does not draw a doubles Takdir even when lastCard belongs to an earlier turn', () => {
    let state = createGame(seeds, fixed(0));
    state.turn = 2;
    state.lastCard = { cardId: 'rupiah-melemah', playerId: 'a' };
    state.log.push({ id: 2, turn: 1, text: 'Ani menarik Rupiah Melemah.', kind: 'card' });
    state.players[0].position = 1;
    state.decks.takdir = ['main-dukun'];

    state = act(state, 'a', 'roll', fixed(0, 0));
    state = act(state, 'a', 'confirm_dice');
    state = act(state, 'a', 'decline_buy', fixed(0), { tileId: 'medan' });

    expect(state.turn).toBe(3);
    expect(state.lastCard).toEqual({ cardId: 'rupiah-melemah', playerId: 'a' });
    expect(state.players[0].hand).toEqual([]);
    expect(state.decks.takdir).toEqual(['main-dukun']);
    expect(state.events?.some(event => event.kind === 'card_drawn' && event.turn === 2)).toBe(false);
  });
});
