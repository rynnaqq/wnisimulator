import { describe, expect, it } from 'vitest';
import { applyAdminAbuseAction, applyGameAction, createGame as createFreshGame, getGameView, resumeGameFlow } from '../../packages/game/src/index.ts';
import type { GameState } from '../../packages/game/src/types.ts';

const seeds = [
  { id: 'a', name: 'Ani', character: 0 },
  { id: 'b', name: 'Budi', character: 1 },
  { id: 'c', name: 'Citra', character: 2 },
];
// Skip-flow tests retain their original Rp10m fixture; fresh-match balance is
// covered by start-two-players.test.ts.
const createGame = (...args: Parameters<typeof createFreshGame>) => {
  const state = createFreshGame(...args);
  state.players.forEach((player) => { player.cash = 10_000_000; });
  return state;
};

function completedTurn(): GameState {
  const state = createGame(seeds, () => 0.4);
  state.decision = { playerId: 'a', kind: 'end', title: '', description: '', options: [{ id: 'end', label: '', action: { type: 'end_turn' } }] };
  return state;
}

function legacySkip(state: GameState): void {
  state.decision = { playerId: state.players[state.turnIndex].id, kind: 'end', title: 'Giliran terlewat', description: '', options: [{ id: 'skip', label: 'Lewati giliran', action: { type: 'skip_turn' } }] };
}

describe('automatic skipped turns', () => {
  it('passes consecutive skipped humans and preserves each turn and global counter', () => {
    const state = completedTurn();
    state.players[1].skipTurns = 2;
    state.players[2].skipTurns = 1;
    state.direction = -1;
    state.reverseTurns = 3;
    state.buildBanTurns = 4;
    const before = structuredClone(state);
    const next = resumeGameFlow(state, () => { throw new Error('Skipping must not consume randomness'); });
    expect(next).toMatchObject({ version: 1, turn: 4, round: 2, turnIndex: 0, direction: 1, reverseTurns: 0, buildBanTurns: 1, decision: { playerId: 'a', kind: 'roll' } });
    expect(next.players.map(player => player.skipTurns)).toEqual([0, 1, 0]);
    expect(next.events).toEqual(state.events);
    expect(next.log).toEqual(state.log);
    expect(state).toEqual(before);
    expect(resumeGameFlow(next)).toBe(next);
  });

  it('automatically passes a skipped player when a real landing completes', () => {
    let state = createGame(seeds, () => 0.4);
    state.players[0].position = 2;
    state.players[1].skipTurns = 1;
    let index = 0;
    state = applyGameAction(state, 'a', { type: 'roll' }, () => [0, 0.2][index++]);
    state = applyGameAction(state, 'a', { type: 'confirm_dice' });
    expect(state).toMatchObject({ turn: 3, turnIndex: 2, decision: { playerId: 'c', kind: 'roll' } });
    expect(state.players[1].skipTurns).toBe(0);
    expect(state.decision.options.map(option => option.action.type)).toEqual(['roll']);
  });

  it('restores Planet Bekasi automatically without a card, rent, salary, or landing effect', () => {
    const state = completedTurn();
    state.players[1].position = -1;
    state.players[1].bekasiReturn = 7;
    state.players[1].skipTurns = 1;
    const next = resumeGameFlow(state);
    expect(next).toMatchObject({ turn: 3, turnIndex: 2, decision: { playerId: 'c', kind: 'roll' } });
    expect(next.players[1]).toMatchObject({ position: 7, bekasiReturn: null, skipTurns: 0, cash: 10_000_000, laps: 0 });
    expect(next.events).toEqual(state.events);
    expect(next.decks).toEqual(state.decks);
    expect(next.stateCash).toBe(0);
  });

  it('handles everyone skipping and long stacks without recursion or a stalled decision', () => {
    const state = completedTurn();
    state.players.forEach(player => { player.skipTurns = 5_000; });
    const next = resumeGameFlow(state);
    expect(next).toMatchObject({ turn: 15_002, round: 5_001, turnIndex: 1, version: 1, decision: { playerId: 'b', kind: 'roll' } });
    expect(next.players.map(player => player.skipTurns)).toEqual([0, 0, 0]);
  });

  it('resumes a legacy skipped checkpoint exactly once and retains old-client compatibility', () => {
    const state = completedTurn();
    state.players[0].position = -1;
    state.players[0].bekasiReturn = 20;
    state.players[0].skipTurns = 2;
    state.players[1].skipTurns = 1;
    legacySkip(state);
    const next = resumeGameFlow(state);
    expect(next).toMatchObject({ version: 1, turn: 3, turnIndex: 2, decision: { playerId: 'c', kind: 'roll' } });
    expect(next.players[0]).toMatchObject({ skipTurns: 1, position: 20, bekasiReturn: null });
    expect(next.players[1].skipTurns).toBe(0);
    expect(resumeGameFlow(next)).toBe(next);
    expect(applyGameAction(state, 'a', { type: 'skip_turn' })).toEqual(next);
  });

  it('ignores eliminated players and preserves a jailed next player decision', () => {
    const state = completedTurn();
    state.players[1].status = 'bankrupt';
    state.players[1].skipTurns = 5;
    state.players[2].skipTurns = 1;
    state.players[0].jailed = true;
    const next = resumeGameFlow(state);
    expect(next).toMatchObject({ turn: 3, round: 2, turnIndex: 0, decision: { playerId: 'a', kind: 'jail' } });
    expect(next.players[1].skipTurns).toBe(5);
    expect(next.players[2].skipTurns).toBe(0);
  });

  it('does not consume a new skip during an unfinished action or a current admin command', () => {
    let state = createGame(seeds, () => 0.4);
    state = applyAdminAbuseAction(state, 'a', { type: 'toggle', enabled: true });
    state = applyAdminAbuseAction(state, 'a', { type: 'skip_turn', playerId: 'a' });
    expect(state.players[0].skipTurns).toBe(1);
    expect(state.decision.kind).toBe('roll');
    expect(resumeGameFlow(state)).toBe(state);
    expect(getGameView(state, 'b')).not.toHaveProperty('adminAbuse');
    expect(getGameView(state, 'b').log).toEqual([expect.objectContaining({ text: 'Permainan dimulai. Ani mendapat giliran pertama.' })]);
    for (const kind of ['card', 'choice', 'roll', 'dice', 'buy', 'jail', 'liquidate', 'target', 'building'] as const) {
      state.decision.kind = kind;
      expect(resumeGameFlow(state), kind).toBe(state);
    }
  });

  it('does not advance completed matches or corrupt checkpoints with unresolved work', () => {
    const state = completedTurn();
    state.players[0].skipTurns = 1;
    legacySkip(state);
    state.debt = { playerId: 'a', creditorId: 'state', amount: 500_000, reason: 'unfinished' };
    expect(resumeGameFlow(state)).toBe(state);
    state.debt = null;
    state.queue = [{ playerId: 'a', effect: { type: 'pay', amount: 100_000 } }];
    expect(resumeGameFlow(state)).toBe(state);
    state.queue = [];
    state.pendingContext = { type: 'end_turn' };
    expect(resumeGameFlow(state)).toBe(state);
    state.pendingContext = null;
    state.status = 'finished';
    expect(resumeGameFlow(state)).toBe(state);
  });
});
