import { describe, expect, it } from 'vitest';
import { applyGameAction, createGame, getGameView, getMatchTiles } from '../../packages/game/src/index.ts';
import type { GameState } from '../../packages/game/src/types.ts';

const seeds = [{ id: 'a', name: 'Ayu', character: 0 }, { id: 'b', name: 'Bima', character: 1 }, { id: 'c', name: 'Citra', character: 2 }];
const act = (state: GameState, id: string, type: string, extra = {}) => applyGameAction(state, id, { type, ...extra }, () => 0);
function rentLanding(cash = 20_000_000) {
  let state = createGame(seeds, () => .5);
  state.players[0].position = 1;
  state.players[0].cash = cash;
  state.properties.medan = { ownerId: 'b', level: 1, toll: false };
  state = act(state, 'a', 'roll');
  return act(state, 'a', 'confirm_dice');
}

describe('landing information and acknowledged rent', () => {
  it('shows the actual destination and owner without charging rent yet', () => {
    const state = rentLanding();
    const tile = getMatchTiles(state)[3];
    expect(state.players[0].position).toBe(3);
    expect(state.players[0].cash).toBe(20_000_000);
    expect(state.players[1].cash).toBe(20_000_000);
    expect(state.decision.kind).toBe('rent');
    expect(getGameView(state, 'a').rent).toMatchObject({ playerId: 'a', tileId: 'medan', ownerId: 'b', ownerName: 'Bima', amount: tile.rents![1] });
    expect(getGameView(state, 'a').landings?.at(-1)).toMatchObject({ playerId: 'a', tileId: 'medan', tileName: tile.name, turn: 1 });
    expect(state.landings?.at(-1)?.description).toContain('Bima');
  });

  it('charges the authoritative rent exactly once after confirmation', () => {
    const state = rentLanding();
    const amount = getMatchTiles(state)[3].rents![1];
    const next = act(state, 'a', 'pay_rent', { tileId: 'medan' });
    expect(next.players[0].cash).toBe(20_000_000 - amount);
    expect(next.players[1].cash).toBe(20_000_000 + amount);
    expect(next.turn).toBe(2);
    expect(next.rent).toBeUndefined();
    expect(next.landings).toEqual(state.landings);
    expect(() => act(next, 'a', 'pay_rent', { tileId: 'medan' })).toThrow();
    expect(state.players[0].cash).toBe(20_000_000);
  });

  it('rejects another player and a forged property on the pending rent', () => {
    const state = rentLanding();
    expect(() => act(state, 'b', 'pay_rent', { tileId: 'medan' })).toThrow();
    expect(() => act(state, 'a', 'pay_rent', { tileId: 'aceh' })).toThrow();
  });

  it('enters the existing debt flow only after acknowledgement and pays once after a sale', () => {
    let state = rentLanding(0);
    const amount = getMatchTiles(state)[3].rents![1];
    state.properties.jakarta.ownerId = 'a';
    state = act(state, 'a', 'pay_rent', { tileId: 'medan' });
    expect(state.decision.kind).toBe('liquidate');
    expect(state.debt).toMatchObject({ playerId: 'a', creditorId: 'b', amount });
    expect(state.rent).toBeUndefined();
    state = act(state, 'a', 'liquidate_property', { tileId: 'jakarta' });
    expect(state.debt).toBeNull();
    expect(state.players[1].cash).toBe(20_000_000 + amount);
    expect(state.turn).toBe(2);
  });

  it('explains when an imprisoned owner sends the rent to the State', () => {
    let state = createGame(seeds, () => .5);
    state.players[0].position = 1;
    state.players[1].jailed = true;
    state.properties.medan.ownerId = 'b';
    state = act(act(state, 'a', 'roll'), 'a', 'confirm_dice');
    expect(state.rent).toMatchObject({ ownerName: 'Bima', creditorId: 'state', creditorName: 'Negara' });
    const amount = state.rent!.amount;
    state = act(state, 'a', 'pay_rent', { tileId: 'medan' });
    expect(state.stateCash).toBe(amount);
    expect(state.players[1].cash).toBe(20_000_000);
  });

  it('does not give a doubles card on ordinary property and preserves the deck', () => {
    let state = createGame(seeds, () => .5);
    state.players[0].position = 1;
    const deck = [...state.decks.takdir];
    state = act(act(state, 'a', 'roll'), 'a', 'confirm_dice');
    state = act(state, 'a', 'decline_buy', { tileId: 'medan' });
    expect(state.turn).toBe(2);
    expect(state.decks.takdir).toEqual(deck);
    expect(state.lastCard).toBeNull();
    expect(state.events?.some(event => event.kind === 'card_drawn')).toBe(false);
    expect(state.landings).toHaveLength(1);
  });

  it('records the randomized city destination across salary, building, and automatic turn changes', () => {
    let state = createGame(seeds, () => .5, {}, { randomizePropertyEconomy: true });
    state.players[0].position = 39;
    state = act(act(state, 'a', 'roll'), 'a', 'confirm_dice');
    const name = getMatchTiles(state)[1].name;
    expect(state.decision.kind).toBe('building');
    expect(state.landings?.at(-1)?.tileName).toBe(name);
    state = act(state, 'a', 'finish_building');
    state = act(state, 'a', 'decline_buy', { tileId: 'aceh' });
    expect(state.turn).toBe(2);
    expect(getGameView(state, 'a').landings?.at(-1)?.tileName).toBe(name);
    expect(state.landings).toHaveLength(1);
  });

  it('handles the creditor resigning while confirmation is pending', () => {
    const state = rentLanding();
    const amount = getMatchTiles(state)[3].rents![1];
    const resigned = act(state, 'b', 'resign');
    const next = act(resigned, 'a', 'pay_rent', { tileId: 'medan' });
    expect(next.stateCash).toBe(20_000_000 + amount);
    expect(next.players[0].cash).toBe(20_000_000 - amount);
    expect(next.debt).toBeNull();
  });
});
