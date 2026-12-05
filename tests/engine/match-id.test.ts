import { describe, expect, it } from 'vitest';
import { applyGameAction, createGame, getGameView } from '../../packages/game/src/index.ts';

const players = [
  { id: 'a', name: 'Ani', character: 0 },
  { id: 'b', name: 'Budi', character: 1 },
];

describe('game match identity', () => {
  it('preserves an assigned identity through actions and public projections', () => {
    const created = createGame(players, () => 0);
    created.matchId = 'ABC234:7';

    const rolled = applyGameAction(created, 'a', { type: 'roll' }, () => 0);

    expect(rolled.matchId).toBe('ABC234:7');
    expect(getGameView(rolled, 'b').matchId).toBe('ABC234:7');
  });

  it('does not add an identity key to legacy projections', () => {
    const legacy = createGame(players, () => 0);

    expect(getGameView(legacy, 'a')).not.toHaveProperty('matchId');
  });
});
