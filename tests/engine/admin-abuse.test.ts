import { describe, expect, it } from 'vitest';
import * as game from '../../packages/game/src/index.ts';
import { applyGameAction, createGame as createFreshGame, getGameView } from '../../packages/game/src/index.ts';
import type { AdminAbuseAction } from '../../packages/game/src/admin-abuse.ts';
import type { Effect, GameAction, GameState } from '../../packages/game/src/types.ts';

const players = [{ id: 'a', name: 'Admin', character: 0 }, { id: 'b', name: 'Bima', character: 1 }, { id: 'c', name: 'Citra', character: 2 }];
const fixed = (...values: number[]) => { let index = 0; return () => values[index++] ?? 0; };
// Preserve the Rp10m fixture used by these cash-flow assertions; fresh matches
// verify Rp20m independently.
const createGame = (...args: Parameters<typeof createFreshGame>) => {
  const state = createFreshGame(...args);
  state.players.forEach((player) => { player.cash = 10_000_000; });
  return state;
};
const act = (state: GameState, action: GameAction, rng = fixed(0)) => applyGameAction(state, state.decision.playerId, action, rng);
const admin = (state: GameState, action: AdminAbuseAction, actorId = 'a', rng = fixed(0)) => {
  expect(typeof game.applyAdminAbuseAction).toBe('function');
  return game.applyAdminAbuseAction(state, actorId, action, rng);
};
const start = () => admin(createGame(players, fixed(0)), { type: 'toggle', enabled: true });
function move(state: GameState, position: number, values: number[] = [0, 0.2]): GameState {
  state.players[state.turnIndex].position = position;
  return act(act(state, { type: 'roll' }, fixed(...values)), { type: 'confirm_dice' });
}
function draw(state: GameState, cardId: string, deck: 'takdir' | 'musibah' = 'takdir'): GameState {
  state.decks[deck] = [cardId];
  return move(state, deck === 'takdir' ? 9 : 4);
}
function queued(state: GameState, effects: Effect[], cardId = 'arisan'): GameState {
  const playerId = state.players[state.turnIndex].id;
  state.lastCard = { cardId, playerId };
  state.queue = effects.map(effect => ({ playerId, effect, cardId }));
  state.decision = { kind: 'end', playerId, title: '', description: '', options: [{ id: 'end', label: '', action: { type: 'end_turn' } }] };
  return act(state, { type: 'end_turn' });
}
const cashTotal = (state: GameState) => state.stateCash + state.players.reduce((sum, player) => sum + player.cash, 0);

describe('authoritative Admin Abuse mutations', () => {
  it('keeps abuse state private while exposing a neutral movement direction projection', () => {
    const old = createGame(players, fixed(0), {}, { randomizePropertyEconomy: true });
    const before = structuredClone(old);
    const enabled = admin(old, { type: 'toggle', enabled: true });
    expect(old).toEqual(before);
    expect(enabled.version).toBe(old.version + 1);
    expect(enabled.adminAbuse).toMatchObject({ enabled: true, used: true, activatedBy: 'a', effects: {} });
    expect(enabled.adminAbuse!.history).toHaveLength(1);
    expect(enabled.propertyEconomy).toEqual(before.propertyEconomy);
    expect(getGameView(createGame(players, fixed(0)), 'a').adminAbuse).toBeUndefined();
    const rigged = admin(enabled, { type: 'rig_dice', playerId: 'b', context: 'movement', values: [2, 5] });
    const own = getGameView(rigged, 'a', { includeAdminAbuse: true });
    const other = getGameView(rigged, 'b');
    expect(other.adminAbuse).toBeUndefined();
    expect(other.movementDirections).toEqual({ a: 1, b: 1, c: 1 });
    expect(own.adminAbuse).toEqual(rigged.adminAbuse);
    own.adminAbuse!.effects.b.nextDice!.values[0] = 6;
    own.adminAbuse!.history[0].text = 'local';
    expect(getGameView(rigged, 'a', { includeAdminAbuse: true }).adminAbuse).toEqual(rigged.adminAbuse);
    expect(other).not.toHaveProperty('queue');
    expect(other).not.toHaveProperty('decks');
  });

  it('removes current and legacy abuse notifications from ordinary views', () => {
    let state = start();
    state = admin(state, { type: 'protect_cards', playerId: 'a' });
    state = draw(state, 'baru-berkas', 'musibah');
    state.log.push({ id: 999, turn: state.turn, kind: 'danger', text: 'Admin Abuse lama: dadu diatur.' });

    const ordinary = getGameView(state, 'b');
    const privateView = getGameView(state, 'a', { includeAdminAbuse: true });
    expect(JSON.stringify(ordinary)).not.toMatch(/admin abuse|blockedByAdmin/i);
    expect(ordinary.events?.some(event => event.kind === 'card_drawn' && event.cardId === 'baru-berkas')).toBe(false);
    expect(ordinary.lastCard).toBeNull();
    expect(privateView.adminAbuse?.history.length).toBeGreaterThan(0);
    expect(privateView.events?.some(event => event.kind === 'card_drawn' && event.cardId === 'baru-berkas')).toBe(true);
    const oldReceipt = game.redactAdminAbuseFromGameView(privateView);
    expect(oldReceipt.log.some(entry => entry.text.includes('menarik'))).toBe(false);
    expect(oldReceipt.lastCard).toBeNull();
    privateView.events!.push({ id: 999, turn: privateView.turn + 1, kind: 'card_drawn', playerId: 'a', cardId: 'baru-berkas' });
    privateView.lastCard = { playerId: 'a', cardId: 'baru-berkas' };
    expect(game.redactAdminAbuseFromGameView(privateView).lastCard).toEqual(privateView.lastCard);
  });

  it('keeps blocked-draw notifications private after the short feedback journal expires', () => {
    const protectedState = admin(start(), { type: 'protect_cards', playerId: 'a' });
    const state = draw(protectedState, 'baru-berkas', 'musibah');
    state.events = [];
    const ordinary = getGameView(state, 'b');
    expect(ordinary.lastCard).toBeNull();
    expect(ordinary.log.some(entry => entry.text.includes('menarik'))).toBe(false);
    const privateView = getGameView(state, 'a', { includeAdminAbuse: true });
    expect(game.redactAdminAbuseFromGameView(privateView).lastCard).toBeNull();
    expect(game.redactAdminAbuseFromGameView(privateView).log.some(entry => entry.text.includes('menarik'))).toBe(false);
  });

  it('omits private marker keys even when their value is false', () => {
    const state = createGame(players, fixed(0));
    state.log[0].adminOnly = false;
    state.events = [{ id: 1, turn: 1, kind: 'card_drawn', cardId: 'arisan', playerId: 'a', blockedByAdmin: false }];
    state.lastCard = { cardId: 'arisan', playerId: 'a', blockedByAdmin: false };
    const ordinary = getGameView(state, 'b');
    expect(JSON.stringify(ordinary)).not.toMatch(/adminOnly|blockedByAdmin/);
    expect(ordinary.lastCard).toEqual({ cardId: 'arisan', playerId: 'a' });
    const saved = game.redactAdminAbuseFromGameView(getGameView(state, 'a', { includeAdminAbuse: true }));
    expect(JSON.stringify(saved)).not.toMatch(/adminOnly|blockedByAdmin/);
  });

  it('requires an active participant, a playing match, enabled mode, and parsed bounded input', () => {
    const old = createGame(players, fixed(0));
    expect(() => admin(old, { type: 'add_cash', playerId: 'b', amount: 1 })).toThrow();
    expect(() => admin(old, { type: 'toggle', enabled: true }, 'outsider')).toThrow();
    const state = start();
    state.players[2].status = 'bankrupt';
    expect(() => admin(state, { type: 'toggle', enabled: false }, 'c')).toThrow();
    expect(() => admin(state, { type: 'protect_tax', playerId: 'c' })).toThrow();
    expect(() => admin(state, { type: 'protect_tax', playerId: 'missing' })).toThrow();
    for (const malformed of [
      { type: 'add_cash', playerId: 'b', amount: 0 },
      { type: 'add_cash', playerId: 'b', amount: 100_000_001 },
      { type: 'remove_cash', playerId: 'b', amount: 0.5 },
      { type: 'rig_dice', playerId: 'b', context: 'movement', values: [7, 1] },
      { type: 'rig_dice', playerId: 'b', context: 'court', values: [1, 2] },
      { type: 'protect_cards', playerId: 'b', enabled: true },
    ]) expect(() => admin(state, malformed as AdminAbuseAction)).toThrow();
    state.status = 'finished';
    expect(() => admin(state, { type: 'toggle', enabled: false })).toThrow();
  });

  it('keeps a bounded public history and sticky use label when disabling', () => {
    let state = start();
    for (let index = 0; index < 55; index++) state = admin(state, { type: 'add_cash', playerId: 'b', amount: 1 });
    state = admin(state, { type: 'protect_tax', playerId: 'b' });
    state = admin(state, { type: 'protect_cards', playerId: 'b' });
    state = admin(state, { type: 'rig_dice', playerId: 'b', context: 'jail', values: [6, 6] });
    state = admin(state, { type: 'skip_turn', playerId: 'b' });
    state = admin(state, { type: 'toggle', enabled: false });
    expect(state.adminAbuse).toMatchObject({ enabled: false, used: true, effects: {} });
    expect(state.adminAbuse!.history).toHaveLength(50);
    expect(state.adminAbuse!.history.at(-1)!.id).toBe(61);
    expect(state.players[1].cash).toBe(10_000_055);
    expect(state.players[1].skipTurns).toBe(1);
    expect(cashTotal(state)).toBe(30_000_000);
    expect(state.log.some(entry => entry.text.includes('Admin Abuse'))).toBe(false);
  });
});

describe('admin cash changes preserve decision flow', () => {
  it('clamps removal and mirrors the actual delta without creating debt', () => {
    let state = start();
    state.players[1].cash = 125_000;
    const total = cashTotal(state);
    const bank = state.stateCash;
    state = admin(state, { type: 'remove_cash', playerId: 'b', amount: 900_000 });
    expect(state.players[1].cash).toBe(0);
    expect(state.stateCash).toBe(bank + 125_000);
    expect(state.debt).toBeNull();
    expect(cashTotal(state)).toBe(total);
    expect(state.decision.kind).toBe('roll');
  });

  it('rebuilds a pending purchase after both funding and removal without landing twice', () => {
    const state = start();
    state.players[0].cash = 600_000;
    let next = move(state, 0);
    expect(next.decision.options.some(option => option.action.type === 'buy')).toBe(false);
    const arrivals = next.log.filter(entry => entry.text.includes('tiba di')).length;
    next = admin(next, { type: 'add_cash', playerId: 'a', amount: 300_000 });
    expect(next.decision.options.some(option => option.action.type === 'buy')).toBe(true);
    next = admin(next, { type: 'remove_cash', playerId: 'a', amount: 100_000 });
    expect(next.decision.options.some(option => option.action.type === 'buy')).toBe(false);
    expect(next.log.filter(entry => entry.text.includes('tiba di'))).toHaveLength(arrivals);
    expect(next.turn).toBe(1);
  });

  it('refreshes building affordability and defends execution of stale cached options', () => {
    const state = start();
    state.properties.aceh.ownerId = 'a';
    state.players[0].cash = 0;
    let window = move(state, 39);
    expect(window.decision.kind).toBe('building');
    const staleBuild = window.decision.options.find(option => option.action.type === 'build')!.action;
    window.players[0].cash = 1;
    expect(() => act(window, staleBuild)).toThrow();
    window.players[0].cash = 1_000_000;
    window = admin(window, { type: 'remove_cash', playerId: 'a', amount: 800_000 });
    expect(window.decision.options.some(option => option.action.type === 'build')).toBe(false);
    window = admin(window, { type: 'add_cash', playerId: 'a', amount: 150_000 });
    expect(window.decision.options.some(option => option.action.type === 'build')).toBe(true);
    const built = act(window, { type: 'build', tileId: 'aceh' });
    expect(built.players[0].cash).toBe(0);
    const buy = move(start(), 0);
    buy.players[0].cash = 1;
    expect(() => act(buy, { type: 'buy', tileId: 'medan' })).toThrow();
  });

  it('funds the actual card debtor, settles once, and resumes remaining payers', () => {
    let state = start();
    state.players[1].cash = 0;
    state.players[2].cash = 0;
    state = draw(state, 'arisan');
    expect(state.debt!.playerId).toBe('b');
    const version = state.version;
    state = admin(state, { type: 'add_cash', playerId: 'b', amount: 300_000 });
    expect(state.version).toBe(version + 1);
    expect(state.players[0].cash).toBe(10_300_000);
    expect(state.players[1].cash).toBe(0);
    expect(state.debt!.playerId).toBe('c');
    state = admin(state, { type: 'add_cash', playerId: 'c', amount: 400_000 });
    expect(state.debt).toBeNull();
    expect(state.players.map(player => player.cash)).toEqual([10_600_000, 0, 100_000]);
    expect(state.turn).toBe(2);
    expect(cashTotal(state)).toBe(10_000_000);
  });

  it('rejects unsafe totals before mutating the input', () => {
    const state = start();
    state.players[1].cash = Number.MAX_SAFE_INTEGER;
    const before = structuredClone(state);
    expect(() => admin(state, { type: 'add_cash', playerId: 'b', amount: 1 })).toThrow();
    expect(state).toEqual(before);
    state.players[1].cash = 1;
    state.stateCash = Number.MAX_SAFE_INTEGER;
    expect(() => admin(state, { type: 'remove_cash', playerId: 'b', amount: 1 })).toThrow();
  });
});

describe('immunity expires on a physical clockwise Gajian crossing', () => {
  it('ignores annual tax but leaves rent, tolls, and existing tax debt intact', () => {
    let state = start();
    state.properties.aceh.ownerId = 'a';
    state = admin(state, { type: 'protect_tax', playerId: 'a' });
    expect(move(state, 1).players[0].cash).toBe(10_000_000);
    expect(move(state, 2).players[0].cash).toBe(9_500_000);
    state.properties.medan.ownerId = 'b';
    let rent = move(state, 0);
    expect(rent).toMatchObject({ decision: { kind: 'rent' }, rent: { playerId: 'a', tileId: 'medan', creditorId: 'b', amount: 250_000 } });
    expect(rent.players[0].cash).toBe(10_000_000);
    rent = act(rent, { type: 'pay_rent', tileId: 'medan' });
    expect(rent.players[0].cash).toBe(9_750_000);
    const debtState = start();
    debtState.players[0].cash = 0;
    debtState.properties.aceh.ownerId = 'a';
    const debt = move(debtState, 1);
    expect(admin(debt, { type: 'protect_tax', playerId: 'a' }).debt!.amount).toBe(500_000);
  });

  it('survives a complete turn cycle and JSON reload', () => {
    let state = admin(start(), { type: 'protect_tax', playerId: 'a' });
    state = admin(state, { type: 'protect_cards', playerId: 'a' });
    for (let index = 0; index < 3; index++) {
      state = move(state, 0);
      state = act(state, { type: 'decline_buy', tileId: 'medan' });
    }
    expect(state.turnIndex).toBe(0);
    expect(state.adminAbuse!.effects.a).toEqual({ taxUntilLap: 1, cardsUntilLap: 1 });
    const reload: GameState = JSON.parse(JSON.stringify(state));
    expect(getGameView(reload, 'a', { includeAdminAbuse: true }).adminAbuse).toEqual(state.adminAbuse);
  });

  it('expires before the build window and destination tax after crossing', () => {
    let state = start();
    state.properties.aceh.ownerId = 'a';
    state.buildBanTurns = 3;
    state = admin(state, { type: 'protect_cards', playerId: 'a' });
    state = admin(state, { type: 'protect_tax', playerId: 'a' });
    state = move(state, 39, [0.2, 0.4]);
    expect(state.players[0].laps).toBe(1);
    expect(state.adminAbuse!.effects.a?.cardsUntilLap).toBeUndefined();
    expect(state.adminAbuse!.effects.a?.taxUntilLap).toBeUndefined();
    expect(state.decision.kind).toBe('building');
    expect(state.decision.options.some(option => option.action.type === 'build')).toBe(false);
    state = act(state, { type: 'finish_building' });
    expect(state.players[0].cash).toBe(10_500_000);
  });

  it('does not expire on backward movement, a card teleport, or a toll crossing', () => {
    const protectedState = admin(start(), { type: 'protect_tax', playerId: 'a' });
    protectedState.direction = -1;
    const backwards = move(protectedState, 1);
    expect(backwards.players[0].laps).toBe(0);
    expect(backwards.adminAbuse!.effects.a.taxUntilLap).toBe(1);
    protectedState.direction = 1;
    const teleported = queued(structuredClone(protectedState), [{ type: 'move', target: 'gajian', resolve: true }]);
    expect(teleported.players[0].position).toBe(0);
    expect(teleported.players[0].laps).toBe(0);
    expect(teleported.adminAbuse!.effects.a.taxUntilLap).toBe(1);
    const tol = move(protectedState, 22);
    expect(tol.players[0].position).toBe(5);
    expect(tol.players[0].laps).toBe(0);
    expect(tol.adminAbuse!.effects.a.taxUntilLap).toBe(1);
  });
});

describe('all-card immunity preserves the rest of the card chain', () => {
  it.each([
    ['main-dukun', 'takdir'], ['arisan', 'takdir'], ['baru-berkas', 'musibah'],
  ] as const)('discards protected draws exactly once without effects: %s', (cardId, deck) => {
    const state = admin(start(), { type: 'protect_cards', playerId: 'a' });
    const next = draw(state, cardId, deck);
    expect(next.players.map(player => player.cash)).toEqual([10_000_000, 10_000_000, 10_000_000]);
    expect(next.players[0].hand).toEqual([]);
    expect(next.discards[deck].filter(id => id === cardId)).toHaveLength(1);
    expect(next.events!.some(event => event.kind === 'card_drawn' && event.cardId === cardId && event.blockedByAdmin === true)).toBe(true);
    expect(next.activeCardId).toBeNull();
    expect(next.turn).toBe(2);
  });

  it('skips other players’ card payments to or from a protected player', () => {
    const protectedState = admin(start(), { type: 'protect_cards', playerId: 'b' });
    const collected = draw(protectedState, 'arisan');
    expect(collected.players.map(player => player.cash)).toEqual([10_300_000, 10_000_000, 9_700_000]);
    const paid = queued(protectedState, [{ type: 'pay', amount: 300_000, to: 'each' }]);
    expect(paid.players.map(player => player.cash)).toEqual([9_700_000, 10_000_000, 10_300_000]);
  });

  it('cancels a protected payer’s unresolved debt while preserving the next payer', () => {
    let state = start();
    state.players[1].cash = 0;
    state.players[2].cash = 0;
    state = draw(state, 'arisan');
    expect(state.debt!.playerId).toBe('b');
    state = admin(state, { type: 'protect_cards', playerId: 'b' });
    expect(state.debt!.playerId).toBe('c');
    expect(state.players[0].cash).toBe(10_000_000);
    state = admin(state, { type: 'add_cash', playerId: 'c', amount: 300_000 });
    expect(state.players[0].cash).toBe(10_300_000);
    expect(state.debt).toBeNull();
    expect(state.turn).toBe(2);
  });

  it('marks the current own draw when protection cancels its unpaid debt', () => {
    const state = start();
    state.players[0].cash = 0;
    const pending = draw(state, 'baru-berkas', 'musibah');
    expect(pending.debt!.playerId).toBe('a');
    const next = admin(pending, { type: 'protect_cards', playerId: 'a' });
    expect(next.debt).toBeNull();
    expect(next.players[0].cash).toBe(0);
    expect(next.events!.find(event => event.kind === 'card_drawn')).toMatchObject({ blockedByAdmin: true });
    expect(next.discards.musibah.filter(id => id === 'baru-berkas')).toHaveLength(1);
    expect(next.turn).toBe(2);
  });

  it('cancels a pending nested card roll without consuming its queued override', () => {
    let state = start();
    state = admin(state, { type: 'rig_dice', playerId: 'a', context: 'card', values: [6] });
    state = draw(state, 'baru-pesanan');
    state = act(state, { type: 'choose', optionId: 'risiko' });
    const next = admin(state, { type: 'protect_cards', playerId: 'a' }, 'a', () => { throw new Error('No new dice should be rolled'); });
    expect(next.players[0].cash).toBe(10_000_000);
    expect(next.adminAbuse!.effects.a.nextDice!.values).toEqual([6]);
    expect(next.pendingContext).toBeNull();
    expect(next.events!.find(event => event.kind === 'card_drawn')).toMatchObject({ blockedByAdmin: true });
    expect(next.turn).toBe(2);
  });

  it('does not undo earlier cash changes when cancelling a pending choice', () => {
    const state = start();
    const pending = queued(state, [
      { type: 'gain', amount: 100_000 },
      { type: 'choice', options: [{ id: 'pay', label: 'Pay', description: '', effects: [{ type: 'pay', amount: 250_000 }] }] },
    ]);
    expect(pending.decision.kind).toBe('choice');
    const next = admin(pending, { type: 'protect_cards', playerId: 'a' });
    expect(next.players[0].cash).toBe(10_100_000);
    expect(next.pendingContext).toBeNull();
    expect(next.turn).toBe(2);
    expect(() => act(next, { type: 'choose', optionId: 'pay' })).toThrow();
  });

  it('cancels an open shield prompt and leaves the held shield untouched', () => {
    const state = start();
    state.players[0].hand = ['doa-orang-tua'];
    const pending = draw(state, 'baru-berkas', 'musibah');
    expect(pending.decision.kind).toBe('card');
    const next = admin(pending, { type: 'protect_cards', playerId: 'a' });
    expect(next.players[0].cash).toBe(10_000_000);
    expect(next.players[0].hand).toEqual(['doa-orang-tua']);
    expect(next.events!.find(event => event.kind === 'card_drawn')!).toMatchObject({ blockedByAdmin: true });
    expect(next.discards.musibah.filter(id => id === 'baru-berkas')).toHaveLength(1);
    expect(next.turn).toBe(2);
  });

  it('keeps protected assets and positions out of global seizures and swaps', () => {
    const state = admin(start(), { type: 'protect_cards', playerId: 'b' });
    state.properties.aceh.ownerId = 'b';
    state.properties.medan.ownerId = 'c';
    const seized = draw(state, 'tanah-kosong');
    expect(seized.properties.aceh.ownerId).toBe('b');
    expect(seized.properties.medan.ownerId).toBe('state');
    state.players[0].position = 1; state.players[1].position = 3; state.players[2].position = 6;
    const swapped = queued(state, [{ type: 'swap_positions' }], 'reshuffle-kabinet');
    expect(swapped.players.map(player => player.position)).toEqual([6, 3, 1]);
  });

  it('refreshes and revalidates pending steal and swap targets', () => {
    const state = start();
    state.properties.aceh.ownerId = 'b';
    state.properties.medan.ownerId = 'c';
    let pending = draw(state, 'sengketa');
    pending = admin(pending, { type: 'protect_cards', playerId: 'b' });
    expect(pending.decision.options.map(option => option.action.tileId)).toEqual(['medan']);
    expect(() => act(pending, { type: 'select_target', tileId: 'aceh' })).toThrow();
    const stolen = act(pending, { type: 'select_target', tileId: 'medan' });
    expect(stolen.properties.medan.ownerId).toBe('a');
    pending = queued(state, [{ type: 'swap_player' }], 'psn');
    pending = admin(pending, { type: 'protect_cards', playerId: 'b' });
    expect(pending.decision.options.map(option => option.action.playerId)).toEqual(['c']);
    expect(() => act(pending, { type: 'select_target', playerId: 'b' })).toThrow();
  });

  it('bypasses ongoing reverse and construction bans only for protected players', () => {
    let state = admin(start(), { type: 'protect_cards', playerId: 'b' });
    state = queued(state, [{ type: 'reverse', rounds: 2 }], 'arus-balik');
    expect(state.direction).toBe(-1);
    const moved = move(state, 13);
    expect(moved.players[1].position).toBe(16);
    let blocked = start();
    blocked.properties.aceh.ownerId = 'a';
    blocked = move(blocked, 39);
    blocked.buildBanTurns = 3;
    blocked = admin(blocked, { type: 'protect_cards', playerId: 'a' });
    expect(blocked.decision.options.some(option => option.action.type === 'build')).toBe(true);
    blocked = admin(blocked, { type: 'clear_effects', playerId: 'a' });
    expect(blocked.decision.options.some(option => option.action.type === 'build')).toBe(false);
    let buy = admin(start(), { type: 'protect_cards', playerId: 'a' });
    buy.buildBanTurns = 3;
    buy = move(buy, 0);
    expect(buy.decision.options.some(option => option.action.type === 'buy')).toBe(true);
  });

  it('prevents held-card use while protected without deleting previously held cards', () => {
    const state = start();
    state.players[0].hand = ['pewaris', 'main-dukun'];
    state.decision.options.push({ id: 'heir', label: '', action: { type: 'roll', cardId: 'pewaris' } });
    const protectedState = admin(state, { type: 'protect_cards', playerId: 'a' });
    expect(protectedState.decision.options.some(option => option.action.cardId)).toBe(false);
    const rolled = act(protectedState, { type: 'roll' }, fixed(0, 0.2));
    expect(rolled.decision.options.some(option => option.action.type === 'alter_die')).toBe(false);
    expect(rolled.players[0].hand).toEqual(['pewaris', 'main-dukun']);
  });
});

describe('one-shot dice overrides', () => {
  it('consumes normal movement RNG before overriding and leaves already shown dice intact', () => {
    const state = admin(start(), { type: 'rig_dice', playerId: 'a', context: 'movement', values: [4, 5] });
    let calls = 0;
    let rolled = act(state, { type: 'roll' }, () => { calls++; return 0; });
    expect(calls).toBe(2);
    expect(rolled.dice).toEqual([4, 5]);
    expect(rolled.adminAbuse!.effects.a?.nextDice).toBeUndefined();
    rolled = admin(rolled, { type: 'rig_dice', playerId: 'a', context: 'movement', values: [1, 2] });
    expect(rolled.dice).toEqual([4, 5]);
    expect(rolled.decision.description).toContain('4 + 5');
    expect(rolled.adminAbuse!.effects.a.nextDice!.values).toEqual([1, 2]);
  });

  it.each([{ values: [2, 4] }, { values: [2, 4, 6] }])('preserves Pewaris’s die unless explicitly overridden: $values', ({ values }) => {
    let state = start();
    state.players[0].hand = ['pewaris'];
    state.decision.options.push({ id: 'heir', label: '', action: { type: 'roll', cardId: 'pewaris' } });
    state = admin(state, { type: 'rig_dice', playerId: 'a', context: 'movement', values });
    let calls = 0;
    const rolled = act(state, { type: 'roll', cardId: 'pewaris' }, () => { calls++; return 0.4; });
    expect(calls).toBe(3);
    expect(rolled.dice).toEqual(values.length === 2 ? [2, 4, 3] : [2, 4, 6]);
    expect(rolled.players[0].hand).toEqual([]);
  });

  it('does not consume a card override during movement and records the real card outcome', () => {
    let state = admin(start(), { type: 'rig_dice', playerId: 'a', context: 'card', values: [6] });
    state = draw(state, 'baru-pesanan');
    state = act(state, { type: 'choose', optionId: 'risiko' });
    expect(state.adminAbuse!.effects.a.nextDice!.context).toBe('card');
    let calls = 0;
    state = act(state, { type: 'effect_roll' }, () => { calls++; return 0; });
    expect(calls).toBe(1);
    expect(state.lastCard!.die).toBe(6);
    expect(state.players[0].cash).toBe(11_000_000);
    expect(state.events!.at(-1)).toMatchObject({ kind: 'dice_rolled', context: 'card', values: [6] });
    expect(state.adminAbuse!.effects.a?.nextDice).toBeUndefined();
  });

  it('uses the override for court outcome and journal after one normal RNG draw', () => {
    let state = admin(start(), { type: 'rig_dice', playerId: 'a', context: 'court', values: [6] });
    state = move(state, 27);
    let calls = 0;
    state = act(state, { type: 'court_roll' }, () => { calls++; return 0; });
    expect(calls).toBe(1);
    expect(state.players[0]).toMatchObject({ cash: 11_000_000, jailed: false });
    expect(state.events!.at(-1)).toMatchObject({ kind: 'dice_rolled', context: 'court', values: [6] });
    expect(state.adminAbuse!.effects.a?.nextDice).toBeUndefined();
  });

  it('uses overridden jail doubles for movement and records both actual dice', () => {
    let state = start();
    state.players[0].jailed = true;
    state.players[0].position = 10;
    state.decision = { kind: 'jail', playerId: 'a', title: '', description: '', options: [{ id: 'roll', label: '', action: { type: 'jail_roll' } }] };
    state = admin(state, { type: 'rig_dice', playerId: 'a', context: 'jail', values: [3, 3] });
    state.decks.takdir = ['main-dukun'];
    let calls = 0;
    state = act(state, { type: 'jail_roll' }, () => { calls++; return 0.2; });
    expect(calls).toBe(2);
    expect(state.players[0]).toMatchObject({ jailed: false, position: 16 });
    expect(state.events![0]).toMatchObject({ kind: 'dice_rolled', context: 'jail', values: [3, 3] });
    state = act(state, { type: 'decline_buy', tileId: 'balikpapan' });
    expect(state.turn).toBe(2);
    expect(state.lastCard).toBeNull();
    expect(state.players[0].hand).toEqual([]);
    expect(state.decks.takdir).toEqual(['main-dukun']);
    expect(state.adminAbuse!.effects.a?.nextDice).toBeUndefined();
  });
});

describe('small admin powers and cleanup', () => {
  it('releases the current jail decision without replaying landing or changing another turn', () => {
    let state = start();
    state.players[1].jailed = true;
    const releasedOther = admin(state, { type: 'release_jail', playerId: 'b' });
    expect(releasedOther.decision).toEqual(state.decision);
    state.players[0].jailed = true;
    state.players[0].jailAttempts = 2;
    state.players[0].position = 10;
    state.decision = { kind: 'jail', playerId: 'a', title: '', description: '', options: [{ id: 'roll', label: '', action: { type: 'jail_roll' } }] };
    state = admin(state, { type: 'release_jail', playerId: 'a' });
    expect(state.players[0]).toMatchObject({ jailed: false, jailAttempts: 0, position: 10 });
    expect(state.decision.kind).toBe('roll');
    expect(state.turn).toBe(1);
  });

  it('keeps an admin-added skip in the future when releasing a live jail decision', () => {
    let state = start();
    state.players[0].jailed = true;
    state.players[0].position = 10;
    state.decision = { kind: 'jail', playerId: 'a', title: '', description: '', options: [{ id: 'roll', label: '', action: { type: 'jail_roll' } }] };
    state = admin(state, { type: 'skip_turn', playerId: 'a' });
    const released = admin(state, { type: 'release_jail', playerId: 'a' });
    expect(released.decision.kind).toBe('roll');
    expect(released.players[0].skipTurns).toBe(1);
    expect(released.turn).toBe(1);
  });

  it('schedules a future skip without taking over a live decision and clear only removes unconsumed effects', () => {
    let state = move(start(), 0);
    const decision = structuredClone(state.decision);
    state = admin(state, { type: 'skip_turn', playerId: 'a' });
    expect(state.decision).toEqual(decision);
    state = admin(state, { type: 'protect_tax', playerId: 'a' });
    state = admin(state, { type: 'rig_dice', playerId: 'a', context: 'movement', values: [6, 6] });
    state = admin(state, { type: 'clear_effects', playerId: 'a' });
    expect(state.adminAbuse!.effects.a).toBeUndefined();
    expect(state.players[0].skipTurns).toBe(1);
    state = act(state, { type: 'decline_buy', tileId: 'medan' });
    for (let index = 0; index < 2; index++) state = act(move(state, 0), { type: 'decline_buy', tileId: 'medan' });
    expect(state.players[0].skipTurns).toBe(0);
    expect(state).toMatchObject({ turn: 5, turnIndex: 1, decision: { playerId: 'b', kind: 'roll' } });
    expect(state.decision.options.map(option => option.action.type)).toEqual(['roll']);
  });

  it('clears an eliminated player’s effects and keeps another player’s effects', () => {
    let state = admin(start(), { type: 'protect_tax', playerId: 'b' });
    state = admin(state, { type: 'protect_cards', playerId: 'a' });
    state = applyGameAction(state, 'b', { type: 'resign' });
    expect(state.adminAbuse!.effects.b).toBeUndefined();
    expect(state.adminAbuse!.effects.a.cardsUntilLap).toBe(1);
  });
});
