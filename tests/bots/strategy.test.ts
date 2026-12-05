import { describe, expect, it } from 'vitest';
import { chooseBotAction } from '../../packages/game/src/bots.ts';
import { applyGameAction, createGame, getGameView } from '../../packages/game/src/index.ts';
import type { DecisionOption } from '../../packages/game/src/types.ts';

function view(kind = 'roll', options: DecisionOption[] = [{ id: 'roll', label: 'Roll', action: { type: 'roll' } }]) {
  const state = createGame([
    { id: 'bot', name: 'Komputer', character: 0 },
    { id: 'a', name: 'A', character: 1 },
    { id: 'b', name: 'B', character: 2 },
  ], () => 0.3);
  state.decision = { kind: kind as typeof state.decision.kind, playerId: 'bot', title: '', description: '', options };
  return getGameView(state, 'bot');
}

describe('computer strategy from its own public view', () => {
  it('chooses a legal action only for its own active decision', () => {
    const game = view();
    expect(chooseBotAction(game, 'bot')).toEqual({ type: 'roll' });
    expect(chooseBotAction(game, 'a')).toBeNull();
    game.status = 'finished';
    expect(chooseBotAction(game, 'bot')).toBeNull();
  });
  it('purchases affordable land while keeping an emergency reserve', () => {
    const game = view('buy', [
      { id: 'buy', label: '', action: { type: 'buy', tileId: 'aceh' } },
      { id: 'skip', label: '', action: { type: 'decline_buy', tileId: 'aceh' } },
    ]);
    expect(chooseBotAction(game, 'bot')?.type).toBe('buy');
    game.players[0].cash = 800_000;
    expect(chooseBotAction(game, 'bot')?.type).toBe('decline_buy');
  });
  it('rolls out of jail when paying would consume its reserve', () => {
    const game = view('jail', [
      { id: 'pay', label: '', action: { type: 'jail_pay' } },
      { id: 'roll', label: '', action: { type: 'jail_roll' } },
    ]);
    game.players[0].cash = 1_600_000;
    expect(chooseBotAction(game, 'bot')?.type).toBe('jail_roll');
    game.players[0].cash = 6_500_000;
    expect(chooseBotAction(game, 'bot')?.type).toBe('jail_pay');
  });
  it('sells an available asset before declaring bankruptcy', () => {
    const game = view('liquidate', [
      { id: 'bankrupt', label: '', action: { type: 'bankrupt' } },
      { id: 'sell', label: '', action: { type: 'liquidate_property', tileId: 'aceh' } },
    ]);
    game.players[0].cash = 0;
    game.debt = { playerId: 'bot', creditorId: 'state', amount: 300_000, reason: 'Test' };
    expect(chooseBotAction(game, 'bot')).toEqual({ type: 'liquidate_property', tileId: 'aceh' });
    game.decision.options.pop();
    expect(chooseBotAction(game, 'bot')?.type).toBe('bankrupt');
  });
  it('runs up to 600 deterministic game actions using only currently legal decisions', () => {
    let seed = 62;
    const rng = () => { seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0; return seed / 0x1_0000_0000; };
    let state = createGame([
      { id: 'bot', name: 'Komputer', character: 0 },
      { id: 'a', name: 'A', character: 1 },
      { id: 'b', name: 'B', character: 2 },
    ], rng);
    const kinds = new Set<string>();
    for (let count = 0; count < 600 && state.status === 'playing'; count++) {
      const id = state.decision.playerId;
      const ownView = getGameView(state, id);
      const action = chooseBotAction(ownView, id);
      expect(action).not.toBeNull();
      expect(ownView.decision.options.map((option) => option.action)).toContainEqual(action);
      kinds.add(state.decision.kind);
      const next = applyGameAction(state, id, action!, rng);
      expect(next.version).toBe(state.version + 1);
      state = next;
    }
    expect(state.turn).toBeGreaterThan(20);
    expect(kinds.has('buy')).toBe(true);
    expect(state.log.some((entry) => entry.kind === 'card')).toBe(true);
  });
});
