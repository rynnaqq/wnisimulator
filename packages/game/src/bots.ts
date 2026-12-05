import { CARD_BY_ID, TILES } from '../../content/src/index.ts';
import { getMatchTile, getMatchTiles } from './market.ts';
import type { Effect, GameAction, GameView } from './types.ts';

const RESERVE = 5_000_000;

/** Evaluates only public card text/effects and this player's private projection. */
function effectsValue(effects: Effect[], view: GameView, botId: string): number {
  const cash = view.players.find((player) => player.id === botId)?.cash ?? 0;
  const others = view.players.filter((player) => player.id !== botId && player.status === 'active').length;
  return effects.reduce((sum, effect) => {
    if (effect.type === 'gain') return sum + effect.amount * (effect.from === 'each' ? others : 1);
    if (effect.type === 'pay') return sum - effect.amount * (effect.to === 'each' ? others : 1);
    if (effect.type === 'pay_percent') return sum - cash * effect.percent / 100;
    if (effect.type === 'skip' || effect.type === 'bekasi') return sum - 800_000;
    if (effect.type === 'seize') return sum - 1_500_000;
    if (effect.type === 'hold' || effect.type === 'free_build' || effect.type === 'steal') return sum + 700_000;
    if (effect.type === 'remove_house') return sum - 500_000;
    if (effect.type === 'move' && effect.target === 'pertamina' && effect.resolve) return sum - Math.max(1, view.dice.reduce((a, b) => a + b, 0)) * 16_000;
    if (effect.type === 'choice') return sum + Math.max(...effect.options.map((option) => effectsValue(option.effects, view, botId)));
    if (effect.type === 'roll') return sum + effect.outcomes.reduce((value, outcome) => value + outcome.values.length / 6 * effectsValue(outcome.effects, view, botId), 0);
    return sum;
  }, 0);
}

function landingValue(view: GameView, botId: string, position: number): number {
  const tile = getMatchTiles(view)[position];
  if (!tile) return -10_000_000;
  const owned = view.properties[tile.id];
  if (tile.kind === 'property') {
    if (!owned.ownerId) return (tile.price ?? 0) * 0.3;
    return owned.ownerId === botId ? 100_000 : -(tile.rents?.[owned.level] ?? 0);
  }
  if (tile.kind === 'court') return -1_500_000;
  if (tile.kind === 'pertamina') return -112_000;
  if (tile.kind === 'tax' || tile.kind === 'pungli' || tile.kind === 'toll') return -600_000;
  if (tile.kind === 'musibah') return -500_000;
  return 0;
}

/** Return an exact legal option; never reads another hand, deck order, or effect queue. */
export function chooseBotAction(view: GameView, botId: string, rng: () => number = Math.random): GameAction | null {
  const player = view.players.find((entry) => entry.id === botId);
  if (view.status !== 'playing' || view.decision.playerId !== botId || !player || player.status !== 'active') return null;
  const options = view.decision.options;
  if (!options.length) return null;
  // A computer gets the same answer-free choices as a human and guesses fairly.
  if (view.decision.kind === 'quiz') return structuredClone(options[Math.floor(Math.max(0, Math.min(.999999999, rng())) * options.length)].action);
  const card = CARD_BY_ID[view.lastCard?.cardId ?? ''];
  const score = (action: GameAction): number => {
    const tile = getMatchTile(view, action.tileId ?? '');
    const property = tile ? view.properties[tile.id] : undefined;
    if (action.type === 'buy') return player.cash - (tile?.price ?? Infinity) >= RESERVE ? 20 : -20;
    if (action.type === 'decline_buy') return 0;
    if (action.type === 'build') {
      const cost = property?.level === 0 ? tile?.buildCost : tile?.upgradeCost;
      return cost && player.cash - cost >= RESERVE ? 10 + ((tile?.rents?.[(property?.level ?? 0) + 1] ?? 0) - (tile?.rents?.[property?.level ?? 0] ?? 0)) / cost : -20;
    }
    if (action.type === 'finish_building') return 0;
    if (action.type === 'jail_pay') return player.cash >= 1_500_000 + RESERVE ? 10 : -10;
    if (action.type === 'jail_roll') return 0;
    if (action.type === 'shield_card') return card && effectsValue(card.effects, view, botId) < -700_000 ? 10 : -10;
    if (action.type === 'resolve_card') return 0;
    if (action.type === 'choose') {
      const choice = card?.effects.find((effect) => effect.type === 'choice');
      const selected = choice?.type === 'choice' ? choice.options.find((entry) => entry.id === action.optionId) : undefined;
      return selected ? effectsValue(selected.effects, view, botId) / 1_000_000 : 0;
    }
    if (action.type === 'liquidate_building' || action.type === 'liquidate_property') {
      const proceeds = Math.floor((action.type === 'liquidate_property' ? tile?.price ?? 0 : property?.level === 2 ? tile?.upgradeCost ?? 0 : tile?.buildCost ?? 0) / 2);
      const debt = view.debt?.amount ?? 0;
      // Prefer a sale that covers the debt, then minimize the income sacrificed.
      const income = action.type === 'liquidate_property' ? tile?.rents?.[0] ?? 0 : (tile?.rents?.[property?.level ?? 0] ?? 0) - (tile?.rents?.[Math.max(0, (property?.level ?? 0) - 1)] ?? 0);
      return 100 + (player.cash + proceeds >= debt ? 10 : 0) - income / Math.max(proceeds, 1);
    }
    if (action.type === 'bankrupt') return -1_000;
    if (action.type === 'roll') return action.cardId && view.ownHand.includes(action.cardId) ? 1 : 0;
    if (action.type === 'alter_die' || action.type === 'set_die') {
      const currentTotal = view.dice.reduce((sum, value) => sum + value, 0);
      const total = currentTotal - (view.dice[action.index ?? 0] ?? 0) + (action.value ?? 0);
      const landing = (player.position + total * view.direction + TILES.length * 2) % TILES.length;
      const currentLanding = (player.position + currentTotal * view.direction + TILES.length * 2) % TILES.length;
      return (landingValue(view, botId, landing) - landingValue(view, botId, currentLanding) - 300_000) / 1_000_000;
    }
    if (action.type === 'select_target' || action.type === 'select_property') {
      if (tile) return (tile.price ?? 0) / 1_000_000;
      const target = view.players.find((entry) => entry.id === action.playerId);
      return target ? landingValue(view, botId, target.position) / 1_000_000 : 0;
    }
    return 0;
  };
  let selected = options[0];
  let best = score(selected.action);
  for (const option of options.slice(1)) {
    const value = score(option.action);
    if (value > best) { selected = option; best = value; }
  }
  return structuredClone(selected.action);
}
