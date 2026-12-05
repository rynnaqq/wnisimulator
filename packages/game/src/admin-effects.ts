import type { AdminDiceContext } from './admin-abuse.ts';
import type { GameState, GameView, Player } from './types.ts';

type ProtectionState = { players: Pick<Player, 'id' | 'status' | 'laps'>[]; adminAbuse?: GameState['adminAbuse'] };

export function cardsProtected(state: ProtectionState, playerId: string): boolean {
  const player = state.players.find(entry => entry.id === playerId);
  return !!(state.adminAbuse?.enabled && player?.status === 'active' && (state.adminAbuse.effects[playerId]?.cardsUntilLap ?? -1) > player.laps);
}

export function movementDirection(state: Pick<GameState | GameView, 'players' | 'adminAbuse' | 'direction'> & { movementDirections?: Record<string, 1 | -1> }, playerId: string): 1 | -1 {
  const projected = state.movementDirections?.[playerId];
  if (projected === 1 || projected === -1) return projected;
  return cardsProtected(state, playerId) ? 1 : state.direction;
}

export function taxProtected(state: GameState, playerId: string): boolean {
  const player = state.players.find(entry => entry.id === playerId);
  return !!(state.adminAbuse?.enabled && player?.status === 'active' && (state.adminAbuse.effects[playerId]?.taxUntilLap ?? -1) > player.laps);
}

export function expireLapProtection(state: GameState, playerId: string): void {
  const effects = state.adminAbuse?.effects[playerId];
  const player = state.players.find(entry => entry.id === playerId);
  if (!effects || !player) return;
  if (effects.taxUntilLap !== undefined && player.laps >= effects.taxUntilLap) delete effects.taxUntilLap;
  if (effects.cardsUntilLap !== undefined && player.laps >= effects.cardsUntilLap) delete effects.cardsUntilLap;
  if (!Object.keys(effects).length) delete state.adminAbuse!.effects[playerId];
}

/** Draw first even for a rigged roll, preserving the authoritative RNG stream. */
export function rollDice(state: GameState, playerId: string, context: AdminDiceContext, count: number, rng: () => number): number[] {
  const values = Array.from({ length: count }, () => Math.floor(Math.max(0, Math.min(0.999999999, rng())) * 6) + 1);
  const effects = state.adminAbuse?.enabled ? state.adminAbuse.effects[playerId] : undefined;
  if (effects?.nextDice?.context === context) {
    effects.nextDice.values.slice(0, count).forEach((value, index) => { values[index] = value; });
    delete effects.nextDice;
    if (!Object.keys(effects).length) delete state.adminAbuse!.effects[playerId];
  }
  return values;
}
