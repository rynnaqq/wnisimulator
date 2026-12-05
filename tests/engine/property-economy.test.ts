import { describe, expect, it } from 'vitest';
import * as game from '../../packages/game/src/index.ts';
import { applyGameAction, createGame as createFreshGame, getGameView, resumeGameFlow, TILES, TILE_BY_ID } from '../../packages/game/src/index.ts';
import type { GameAction, GameState, PropertyEconomy } from '../../packages/game/src/types.ts';

const players = [
  { id: 'a', name: 'Ayu', character: 0 },
  { id: 'b', name: 'Bima', character: 1 },
];
const aceh: PropertyEconomy[string] = { price: 950_000, rents: [250_000, 630_000, 1_060_000], buildCost: 440_000, upgradeCost: 560_000 };
const medan: PropertyEconomy[string] = { price: 650_000, rents: [190_000, 410_000, 680_000], buildCost: 300_000, upgradeCost: 380_000 };
const seeded = (initial: number) => {
  let seed = initial;
  return () => { seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0; return seed / 0x1_0000_0000; };
};
// Keep historical economy scenarios at Rp10m to isolate prices and deltas. The
// new-match Rp20m balance is asserted independently.
const createGame = (...args: Parameters<typeof createFreshGame>) => {
  const state = createFreshGame(...args);
  state.players.forEach((player) => { player.cash = 10_000_000; });
  return state;
};
const marketState = () => {
  const state = createGame(players, () => 0);
  state.propertyEconomy = structuredClone({ aceh, medan });
  return state;
};
const act = (state: GameState, action: GameAction, rng = () => 0) => applyGameAction(state, 'a', action, rng);
function land(state: GameState, position: number): GameState {
  state.players[0].position = position - 3;
  let calls = 0;
  return act(act(state, { type: 'roll' }, () => calls++ ? 0.2 : 0), { type: 'confirm_dice' });
}
function buildWindow(state: GameState): GameState {
  state.players[0].position = 39;
  let calls = 0;
  return act(act(state, { type: 'roll' }, () => calls++ ? 0.2 : 0), { type: 'confirm_dice' });
}

describe('new-match property economy', () => {
  it('replays a seed into the same complete 25-city snapshot and varies new matches', () => {
    const first = createGame(players, seeded(81), {}, { randomizePropertyEconomy: true });
    expect(first.propertyEconomy).toBeDefined();
    expect(Object.keys(first.propertyEconomy!)).toHaveLength(25);
    expect(Object.keys(first.propertyEconomy!).sort()).toEqual(TILES.filter(tile => tile.kind === 'property').map(tile => tile.id).sort());
    expect(first.propertyEconomy).toEqual(createGame(players, seeded(81), {}, { randomizePropertyEconomy: true }).propertyEconomy);
    expect(first.propertyEconomy).not.toEqual(createGame(players, seeded(82), {}, { randomizePropertyEconomy: true }).propertyEconomy);
    expect(Object.keys(first.propertyCities!)).toHaveLength(25);
    expect(new Set(Object.values(first.propertyCities!).map(city => city.regionCode)).size).toBe(25);
    expect(first.propertyCities).toEqual(createGame(players, seeded(81), {}, { randomizePropertyEconomy: true }).propertyCities);
    expect(first.propertyCities).not.toEqual(createGame(players, seeded(82), {}, { randomizePropertyEconomy: true }).propertyCities);
    for (const tile of TILES.filter(tile => tile.kind === 'property')) {
      const value = first.propertyEconomy![tile.id];
      const city = first.propertyCities![tile.id];
      expect(value.price % 50_000).toBe(0);
      expect(value.price).toBe(Math.round(city.wage * 0.75 / 50_000) * 50_000);
      const fields = [...value.rents, value.buildCost, value.upgradeCost];
      fields.forEach(amount => {
        expect(amount % 10_000).toBe(0);
        expect(amount).toBeGreaterThan(0);
      });
      expect(value.rents[0]).toBeLessThan(value.rents[1]);
      expect(value.rents[1]).toBeLessThan(value.rents[2]);
    }
  });

  it('selects unique cities after the existing deck shuffle sequence without changing decks', () => {
    let shuffleCalls = 0;
    const legacy = createGame(players, () => { shuffleCalls++; return 0.4; });
    let calls = 0;
    const state = createGame(players, () => calls++ < shuffleCalls ? 0.4 : (calls - shuffleCalls) % 2 ? 0 : 0.999999, {}, { randomizePropertyEconomy: true });
    expect(state.propertyEconomy).toBeDefined();
    expect(calls).toBe(shuffleCalls + 25);
    expect(state.decks).toEqual(legacy.decks);
    expect(state.stopDecks).toEqual(legacy.stopDecks);
    expect(new Set(Object.values(state.propertyCities!).map(city => city.regionCode)).size).toBe(25);
    const byWage = Object.entries(state.propertyCities!).sort((a,b) => a[1].wage - b[1].wage);
    byWage.slice(1).forEach(([id], index) => expect(state.propertyEconomy![id].price).toBeGreaterThanOrEqual(state.propertyEconomy![byWage[index][0]].price));
  });

  it('shares saved city metadata without aliases and does not reroll it after reload', () => {
    const state = createGame(players, seeded(10), {}, { randomizePropertyEconomy: true });
    const view = getGameView(state, 'a');
    expect(view.propertyCities).toEqual(state.propertyCities);
    view.propertyCities!.aceh.name = 'Changed';
    expect(state.propertyCities!.aceh.name).not.toBe('Changed');
    const reloaded: GameState = JSON.parse(JSON.stringify(state));
    const next = act(reloaded, { type: 'roll' }, () => .2);
    expect(next.propertyCities).toEqual(state.propertyCities);
    expect(game.getMatchTile(next, 'aceh')?.name).toBe(state.propertyCities!.aceh.name);
    expect(game.getMatchTile(next, 'pungli')?.description).toContain(state.propertyCities!.bandung.name);
    expect(game.getMatchTile(next, 'bandung')?.description).toContain('Pungli');
  });

  it('sends the same snapshot to every player with no writable aliases', () => {
    const state = marketState();
    const other = getGameView(state, 'b');
    const own = getGameView(state, 'a');
    expect(own.propertyEconomy).toEqual({ aceh, medan });
    expect(other.propertyEconomy).toEqual(own.propertyEconomy);
    own.propertyEconomy!.aceh.rents[0] = 1;
    own.propertyEconomy!.aceh.price = 1;
    expect(state.propertyEconomy!.aceh).toEqual(aceh);
    expect(other.propertyEconomy!.aceh).toEqual(aceh);
  });

  it('keeps the saved snapshot through actions, JSON reload, and resumed old checkpoints', () => {
    const state = marketState();
    const reloaded: GameState = JSON.parse(JSON.stringify(state));
    const next = act(reloaded, { type: 'roll' }, () => 0.2);
    expect(next.propertyEconomy).toEqual({ aceh, medan });
    expect(next.propertyEconomy).not.toBe(reloaded.propertyEconomy);
    next.decision = { kind: 'end', playerId: 'a', title: '', description: '', options: [{ id: 'end', label: '', action: { type: 'end_turn' } }] };
    expect(resumeGameFlow(next, () => { throw new Error('Economy must not reroll'); }).propertyEconomy).toEqual({ aceh, medan });
  });

  it('returns isolated match tiles, keeps special tiles fixed, and supports legacy prices', () => {
    expect(typeof game.getMatchTiles).toBe('function');
    expect(typeof game.getMatchTile).toBe('function');
    const state = marketState();
    const base = structuredClone(TILES);
    const tiles = game.getMatchTiles(state);
    const lookup = game.getMatchTile(state, 'aceh')!;
    expect(lookup).toMatchObject(aceh);
    expect(tiles.find(tile => tile.id === 'aceh')).toMatchObject(aceh);
    lookup.rents![0] = 1;
    lookup.price = 1;
    tiles.find(tile => tile.id === 'medan')!.rents![0] = 1;
    expect(state.propertyEconomy).toEqual({ aceh, medan });
    expect(TILES).toEqual(base);
    expect(TILE_BY_ID.aceh.price).toBe(750_000);
    state.propertyEconomy!.gajian = structuredClone(aceh);
    expect(game.getMatchTile(state, 'gajian')).toEqual(TILE_BY_ID.gajian);
    expect(game.getMatchTile(state, 'missing')).toBeUndefined();
    expect(game.getMatchTiles()).toEqual(TILES);
    expect(game.getMatchTiles(null)).toEqual(TILES);
    delete state.propertyEconomy;
    expect(game.getMatchTile(state, 'aceh')!.price).toBe(750_000);
    expect(game.getMatchTiles(state)).toEqual(TILES);
  });
});

describe('engine uses stored match prices', () => {
  it('offers and charges the stored land price while ignoring forged action prices', () => {
    let state = land(marketState(), 3);
    expect(state.decision.kind).toBe('buy');
    expect(state.decision.description).toContain('Rp650.000');
    const forged = { type: 'buy', tileId: 'medan', price: 1, propertyEconomy: { medan: { price: 1 } } } as GameAction;
    state = act(state, forged);
    expect(state.properties.medan.ownerId).toBe('a');
    expect(state.players[0].cash).toBe(9_350_000);
    expect(state.stateCash).toBe(650_000);
    expect(state.propertyEconomy!.medan).toEqual(medan);
  });

  it('uses the stored price at the affordability boundary', () => {
    const state = marketState();
    state.players[0].cash = 700_000;
    const affordable = land(state, 3);
    expect(affordable.decision.options.some(option => option.action.type === 'buy')).toBe(true);
    state.players[0].cash = 649_999;
    expect(land(state, 3).decision.options.some(option => option.action.type === 'buy')).toBe(false);
  });

  it.each([0, 1, 2] as const)('charges the stored rent for building level %i', level => {
    const state = marketState();
    state.properties.medan = { ownerId: 'b', level, toll: false };
    const pending = land(state, 3);
    const rent = [190_000, 410_000, 680_000][level];
    expect(pending).toMatchObject({ decision: { kind: 'rent' }, rent: { playerId: 'a', tileId: 'medan', creditorId: 'b', amount: rent } });
    expect(pending.players.map(player => player.cash)).toEqual([10_000_000, 10_000_000]);
    const next = act(pending, { type: 'pay_rent', tileId: 'medan' });
    expect(next.players[0].cash).toBe(10_000_000 - rent);
    expect(next.players[1].cash).toBe(10_000_000 + rent);
  });

  it.each([
    { level: 0 as const, cost: 440_000, after: 1 },
    { level: 1 as const, cost: 560_000, after: 2 },
  ])('uses the stored build cost at level $level', ({ level, cost, after }) => {
    const state = marketState();
    state.properties.aceh = { ownerId: 'a', level, toll: false };
    const window = buildWindow(state);
    expect(window.decision.kind).toBe('building');
    expect(window.decision.options.find(option => option.action.tileId === 'aceh')!.label).toContain(cost.toLocaleString('id-ID'));
    const next = act(window, { type: 'build', tileId: 'aceh' });
    expect(next.players[0].cash).toBe(11_000_000 - cost);
    expect(next.properties.aceh.level).toBe(after);
    expect(next.stateCash).toBe(cost - 1_000_000);
  });

  it.each([
    { level: 0 as const, action: 'liquidate_property', proceeds: 475_000 },
    { level: 1 as const, action: 'liquidate_building', proceeds: 220_000 },
    { level: 2 as const, action: 'liquidate_building', proceeds: 280_000 },
  ])('uses stored sale proceeds and debt options at level $level', ({ level, action, proceeds }) => {
    const state = marketState();
    state.players[0].cash = 0;
    state.properties.aceh = { ownerId: 'a', level, toll: false };
    state.properties.medan = { ownerId: 'b', level: 0, toll: false };
    const pending = land(state, 3);
    expect(pending.decision.kind).toBe('rent');
    expect(pending.debt).toBeNull();
    expect(pending.rent).toMatchObject({ playerId: 'a', tileId: 'medan', creditorId: 'b', amount: 190_000 });
    const debt = act(pending, { type: 'pay_rent', tileId: 'medan' });
    expect(debt.decision.kind).toBe('liquidate');
    expect(debt.debt!.amount).toBe(190_000);
    expect(debt.decision.options.find(option => option.action.tileId === 'aceh')!.label).toContain(proceeds.toLocaleString('id-ID'));
    const next = act(debt, { type: action, tileId: 'aceh' });
    expect(next.debt).toBeNull();
    expect(next.players[0].cash).toBe(proceeds - 190_000);
    expect(next.players[1].cash).toBe(10_190_000);
  });

  it('seizes the city with the highest stored price', () => {
    const state = marketState();
    state.properties.aceh.ownerId = 'a';
    state.properties.medan.ownerId = 'a';
    state.queue = [{ playerId: 'a', effect: { type: 'seize', scope: 'self', which: 'most_expensive', toll: true } }];
    state.decision = { kind: 'end', playerId: 'a', title: '', description: '', options: [{ id: 'end', label: '', action: { type: 'end_turn' } }] };
    const next = act(state, { type: 'end_turn' });
    expect(next.properties.aceh).toEqual({ ownerId: 'state', level: 0, toll: true });
    expect(next.properties.medan.ownerId).toBe('a');
  });

  it('keeps static prices in legacy matches without generating a snapshot during play', () => {
    const old = createGame(players, () => 0);
    expect(old.propertyEconomy).toBeUndefined();
    delete old.propertyEconomy;
    const next = act(land(old, 3), { type: 'buy', tileId: 'medan' });
    expect(next.players[0].cash).toBe(9_150_000);
    expect(next.propertyEconomy).toBeUndefined();
    expect(getGameView(next, 'a').propertyEconomy).toBeUndefined();
  });
});
