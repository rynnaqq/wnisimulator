import { describe, expect, it } from 'vitest';
import { applyGameAction, createGame, getGameView } from '../../packages/game/src/index.ts';
import { chooseBotAction } from '../../packages/game/src/bots.ts';

function fixture() {
  const state = createGame([
    { id: 'bot', name: 'Komputer', character: 0 },
    { id: 'bekasi', name: 'Bekasi', character: 1 },
    { id: 'other', name: 'Other', character: 2 },
  ], () => 0.3);
  state.players[1].position = -1;
  state.players[1].bekasiReturn = 3;
  state.players[2].position = 3;
  return state;
}

describe('computer swap targets on Planet Bekasi', () => {
  it('safely scores a stale off-board target without reading a missing tile', () => {
    const state = fixture();
    state.decision = { kind: 'target', playerId: 'bot', title: '', description: '', options: [
      { id: 'bekasi', label: '', action: { type: 'select_target', playerId: 'bekasi' } },
      { id: 'other', label: '', action: { type: 'select_target', playerId: 'other' } },
    ] };
    expect(chooseBotAction(getGameView(state, 'bot'), 'bot')).toEqual({ type: 'select_target', playerId: 'other' });
  });
  it('excludes off-board players when generating swap choices', () => {
    const state = fixture();
    state.pendingContext = { type: 'card_roll', effect: { type: 'roll', outcomes: [{ values: [1, 2, 3, 4, 5, 6], text: 'Swap', effects: [{ type: 'swap_player' }] }] } };
    state.decision = { kind: 'roll', playerId: 'bot', title: '', description: '', options: [{ id: 'roll', label: '', action: { type: 'effect_roll' } }] };
    const next = applyGameAction(state, 'bot', { type: 'effect_roll' }, () => 0.3);
    expect(next.decision.kind).toBe('target');
    expect(next.decision.options.map((option) => option.action.playerId)).toEqual(['other']);
  });
  it('rejects an old pending swap choice that now points outside the board', () => {
    const state = fixture();
    state.pendingContext = { type: 'target', effect: { type: 'swap_player' } };
    state.decision = { kind: 'target', playerId: 'bot', title: '', description: '', options: [{ id: 'bekasi', label: '', action: { type: 'select_target', playerId: 'bekasi' } }] };
    expect(() => applyGameAction(state, 'bot', { type: 'select_target', playerId: 'bekasi' })).toThrow('Target pemain sudah tidak valid.');
  });
});
