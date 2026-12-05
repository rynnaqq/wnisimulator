import { describe, expect, it } from 'vitest';
import { chooseBotAction } from '../../packages/game/src/bots.ts';
import { createGame, getGameView } from '../../packages/game/src/index.ts';
import type { DecisionOption, GameDecision } from '../../packages/game/src/types.ts';

function view(kind: GameDecision['kind'], options: DecisionOption[]) {
  const state = createGame([{ id: 'bot', name: 'Bot', character: 0 }, { id: 'a', name: 'Ayu', character: 1 }], () => 0);
  state.decision = { kind, playerId: 'bot', title: '', description: '', options };
  const game = getGameView(state, 'bot');
  game.propertyEconomy = {
    aceh: { price: 950_000, rents: [250_000, 630_000, 1_060_000], buildCost: 440_000, upgradeCost: 560_000 },
    medan: { price: 650_000, rents: [190_000, 410_000, 680_000], buildCost: 300_000, upgradeCost: 380_000 },
  };
  return game;
}

describe('bots follow the public match economy', () => {
  it('keeps its reserve against the stored purchase price', () => {
    const game = view('buy', [
      { id: 'buy', label: '', action: { type: 'buy', tileId: 'aceh' } },
      { id: 'skip', label: '', action: { type: 'decline_buy', tileId: 'aceh' } },
    ]);
    game.players[0].cash = 5_949_999;
    expect(chooseBotAction(game, 'bot')).toEqual({ type: 'decline_buy', tileId: 'aceh' });
    game.players[0].cash = 5_950_000;
    expect(chooseBotAction(game, 'bot')).toEqual({ type: 'buy', tileId: 'aceh' });
  });

  it.each([0, 1] as const)('keeps its reserve against the stored build cost at level %i', level => {
    const game = view('building', [
      { id: 'build', label: '', action: { type: 'build', tileId: 'aceh' } },
      { id: 'finish', label: '', action: { type: 'finish_building' } },
    ]);
    game.properties.aceh = { ownerId: 'bot', level, toll: false };
    game.players[0].cash = level === 0 ? 5_439_999 : 5_559_999;
    expect(chooseBotAction(game, 'bot')).toEqual({ type: 'finish_building' });
    game.players[0].cash = level === 0 ? 5_440_000 : 5_560_000;
    expect(chooseBotAction(game, 'bot')).toEqual({ type: 'build', tileId: 'aceh' });
  });

  it('selects an asset whose stored sale value covers the debt', () => {
    const game = view('liquidate', [
      { id: 'medan', label: '', action: { type: 'liquidate_property', tileId: 'medan' } },
      { id: 'aceh', label: '', action: { type: 'liquidate_property', tileId: 'aceh' } },
    ]);
    game.players[0].cash = 0;
    game.debt = { playerId: 'bot', creditorId: 'state', amount: 400_000, reason: 'Rent' };
    expect(chooseBotAction(game, 'bot')).toEqual({ type: 'liquidate_property', tileId: 'aceh' });
  });

  it('targets the city with the highest stored value', () => {
    const game = view('target', [
      { id: 'medan', label: '', action: { type: 'select_target', tileId: 'medan' } },
      { id: 'aceh', label: '', action: { type: 'select_target', tileId: 'aceh' } },
    ]);
    expect(chooseBotAction(game, 'bot')).toEqual({ type: 'select_target', tileId: 'aceh' });
  });

  it('uses stored rent when choosing a player position to swap into', () => {
    const game = view('target', [
      { id: 'aceh-owner', label: '', action: { type: 'select_target', playerId: 'aceh-owner' } },
      { id: 'medan-owner', label: '', action: { type: 'select_target', playerId: 'medan-owner' } },
    ]);
    game.players.push({ ...game.players[1], id: 'aceh-owner', position: 1 }, { ...game.players[1], id: 'medan-owner', position: 3 });
    game.properties.aceh = { ownerId: 'a', level: 0, toll: false };
    game.properties.medan = { ownerId: 'a', level: 0, toll: false };
    expect(chooseBotAction(game, 'bot')).toEqual({ type: 'select_target', playerId: 'medan-owner' });
  });
});
