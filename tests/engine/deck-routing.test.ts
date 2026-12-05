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

function drawAt(state: GameState, position: number, drawRng = fixed(0)): GameState {
  state.players[state.turnIndex].position = position;
  const playerId = state.players[state.turnIndex].id;
  const rolled = applyGameAction(state, playerId, { type: 'roll' }, fixed(0, 0.2));
  return applyGameAction(rolled, playerId, { type: 'confirm_dice' }, drawRng);
}

function pileCards(state: GameState): string[] {
  return [
    ...state.decks.takdir, ...state.decks.musibah,
    ...state.discards.takdir, ...state.discards.musibah,
    ...state.stopDecks.takdir, ...state.stopDecks.musibah,
  ];
}

describe('authoritative deck routing for persisted matches', () => {
  it('draws a Takdir card when a legacy Takdir pile starts with a current Musibah card', () => {
    const saved = createGame(seeds, fixed(0));
    saved.decks = { takdir: ['rupiah-melemah', 'arisan'], musibah: [] };
    saved.discards = { takdir: [], musibah: [] };
    saved.stopDecks = { takdir: [], musibah: [] };

    const next = drawAt(saved, 9, fixed(0.9));

    expect(next.lastCard?.cardId).toBe('arisan');
    expect(next.decks.musibah).toEqual(['rupiah-melemah']);
    expect(saved.decks).toEqual({ takdir: ['rupiah-melemah', 'arisan'], musibah: [] });
  });

  it('repairs simultaneous main-pile swaps without losing or duplicating either card', () => {
    const saved = createGame(seeds, fixed(0));
    saved.decks = { takdir: ['rupiah-melemah'], musibah: ['arisan'] };
    saved.discards = { takdir: [], musibah: [] };
    saved.stopDecks = { takdir: [], musibah: [] };

    const next = drawAt(saved, 9);

    expect(next.lastCard?.cardId).toBe('arisan');
    expect(pileCards(next).sort()).toEqual(['arisan', 'rupiah-melemah'].sort());
    expect(next.decks.musibah).toEqual(['rupiah-melemah']);
  });

  it('routes wrong discards before recycling while preserving destination order', () => {
    const saved = createGame(seeds, fixed(0));
    saved.decks = { takdir: [], musibah: [] };
    saved.discards = {
      takdir: ['rupiah-melemah', 'arisan'],
      musibah: ['baru-berkas', 'main-dukun'],
    };
    saved.stopDecks = { takdir: [], musibah: [] };

    const next = drawAt(saved, 9, fixed(0.9));

    expect(next.lastCard?.cardId).toBe('arisan');
    expect(next.discards.musibah).toEqual(['baru-berkas', 'rupiah-melemah']);
    expect(next.discards.takdir).toEqual(['arisan']);
    expect(next.decks.takdir).toEqual(['main-dukun']);
  });

  it('keeps repaired STOP reserves private until activation and merges them into the right decks', () => {
    const saved = createGame(seeds, fixed(0));
    saved.players.forEach((player) => { player.laps = 2; });
    saved.players[0].laps = 1;
    saved.players[0].position = 39;
    saved.players[1].hand = ['main-dukun'];
    saved.activeCardId = 'arisan';
    saved.queue = [{ playerId: 'b', cardId: 'rupiah-melemah', effect: { type: 'pay', amount: 100_000 } }];
    saved.decks = { takdir: [], musibah: [] };
    saved.discards = { takdir: [], musibah: [] };
    saved.stopDecks = { takdir: ['groundbreaking'], musibah: ['psn'] };

    const rolled = applyGameAction(saved, 'a', { type: 'roll' }, fixed(0, 0));
    const next = applyGameAction(rolled, 'a', { type: 'confirm_dice' }, fixed(0));

    expect(next.stopActive).toBe(true);
    expect(next.stopDecks).toEqual({ takdir: [], musibah: [] });
    expect(next.decks.takdir).toEqual(['psn']);
    expect(next.decks.musibah).toEqual(['groundbreaking']);
    expect(next.players[1].hand).toEqual(['main-dukun']);
    expect(next.activeCardId).toBe('arisan');
    expect(next.queue).toEqual(saved.queue);
  });

  it('is stable on later draws after repairing all three pile zones once', () => {
    let state = createGame(seeds, fixed(0));
    state.decks = { takdir: ['rupiah-melemah', 'arisan'], musibah: ['main-dukun', 'baru-berkas'] };
    state.discards = { takdir: ['baru-kurir'], musibah: ['baterai-sekarat'] };
    state.stopDecks = { takdir: ['groundbreaking'], musibah: ['psn'] };

    state = drawAt(state, 9);
    const afterFirstRepair = {
      decks: structuredClone(state.decks),
      discards: structuredClone(state.discards),
      stopDecks: structuredClone(state.stopDecks),
    };
    state = drawAt(state, 4);

    expect(state.lastCard?.cardId).toBe('baru-berkas');
    expect(afterFirstRepair.stopDecks).toEqual({ takdir: ['psn'], musibah: ['groundbreaking'] });
    expect(state.stopDecks).toEqual(afterFirstRepair.stopDecks);
    expect(pileCards(state).sort()).toEqual([
      'rupiah-melemah', 'arisan', 'main-dukun', 'baru-berkas',
      'baru-kurir', 'baterai-sekarat', 'groundbreaking', 'psn',
    ].sort());
  });

  it('quarantines an unknown persisted ID and draws the next valid card', () => {
    const saved = createGame(seeds, fixed(0));
    saved.decks = { takdir: ['removed-card', 'arisan'], musibah: [] };
    saved.discards = { takdir: [], musibah: [] };
    saved.stopDecks = { takdir: [], musibah: [] };

    const next = drawAt(saved, 9);

    expect(next.lastCard?.cardId).toBe('arisan');
    expect(next.discards.takdir).toEqual(['removed-card', 'arisan']);
    expect(pileCards(next).filter((id) => id === 'removed-card')).toHaveLength(1);
  });
});
