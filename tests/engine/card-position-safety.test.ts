import { describe, expect, it } from 'vitest';
import { applyGameAction, createGame } from '../../packages/game/src/index';

function drawReshuffle(onBoard = 2) {
  let game = createGame([
    { id: 'a', name: 'Ayu', character: 0 },
    { id: 'c', name: 'Citra', character: 2 },
    { id: 'b', name: 'Bima', character: 1 },
  ], () => .5);
  game.players[0].position = 9;
  game.players[1].position = onBoard > 1 ? 18 : -1;
  game.players[1].bekasiReturn = onBoard > 1 ? null : 8;
  game.players[2].position = -1;
  game.players[2].bekasiReturn = 5;
  game.players[2].skipTurns = 1;
  game.decks.takdir = ['reshuffle-kabinet'];
  let dice = 0;
  game = applyGameAction(game, 'a', { type: 'roll' }, () => dice++ ? .2 : 0);
  return applyGameAction(game, 'a', { type: 'confirm_dice' }, () => .5);
}

describe('Reshuffle stays on the main board', () => {
  it('rotates only on-board pawns and preserves Bekasi isolation and return position', () => {
    const game = drawReshuffle();
    expect(game.players.map(player => player.position)).toEqual([18, 12, -1]);
    expect(game.players[2]).toMatchObject({ bekasiReturn: 5, skipTurns: 1 });
    expect(game.players.filter(player => player.bekasiReturn === null).every(player => player.position >= 0 && player.position < 40)).toBe(true);
  });
  it('leaves a sole on-board pawn in place and returns the others only through their automatic skipped turns', () => {
    const game = drawReshuffle(1);
    expect(game.players[0].position).toBe(12);
    expect(game.players[1]).toMatchObject({ position: 8, bekasiReturn: null, skipTurns: 0 });
    expect(game.players[2]).toMatchObject({ position: 5, bekasiReturn: null, skipTurns: 0 });
    expect(game).toMatchObject({ turn: 4, turnIndex: 0, decision: { playerId: 'a', kind: 'roll' } });
  });
});
