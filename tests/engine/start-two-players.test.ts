import { describe, expect, it } from 'vitest';
import { createGame } from '../../packages/game/src/index.ts';

const players = [
  { id: 'a', name: 'Ayu', character: 0 },
  { id: 'b', name: 'Bima', character: 1 },
];

describe('match player count and starting funds', () => {
  it('starts a two-player match with Rp20 million for each player', () => {
    const game = createGame(players, () => 0);

    expect(game.players).toHaveLength(2);
    expect(game.players.map((player) => player.cash)).toEqual([20_000_000, 20_000_000]);
  });

  it('keeps the supported match size between two and five players', () => {
    expect(() => createGame(players.slice(0, 1), () => 0)).toThrow('Permainan membutuhkan 2–5 pemain.');
    expect(() => createGame([
      ...players,
      { id: 'c', name: 'Citra', character: 2 },
      { id: 'd', name: 'Dewi', character: 3 },
      { id: 'e', name: 'Eko', character: 4 },
      { id: 'f', name: 'Fajar', character: 5 },
    ], () => 0)).toThrow('Permainan membutuhkan 2–5 pemain.');
  });
});
