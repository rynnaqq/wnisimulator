/** Privileged match operations. Authorization belongs to the authenticated server. */
export type AdminDiceContext = 'movement' | 'card' | 'court' | 'jail';
export type AdminAbuseAction =
  | { type: 'toggle'; enabled: boolean }
  | { type: 'add_cash' | 'remove_cash'; playerId: string; amount: number }
  | { type: 'protect_tax' | 'protect_cards' | 'release_jail' | 'skip_turn' | 'clear_effects'; playerId: string }
  | { type: 'rig_dice'; playerId: string; context: AdminDiceContext; values: number[] };

export interface AdminPlayerEffects {
  /** Expires on the next physical, clockwise crossing of Gajian. */
  taxUntilLap?: number;
  cardsUntilLap?: number;
  /** Consumed by the next fresh roll in this context; existing dice stay unchanged. */
  nextDice?: { context: AdminDiceContext; values: number[] };
}
export interface AdminAbuseEntry {
  id: number;
  turn: number;
  actorId: string;
  action: AdminAbuseAction;
  text: string;
}
export interface AdminAbuseState {
  enabled: boolean;
  /** Retained even after disabling so a played match stays labeled. */
  used: boolean;
  activatedBy: string;
  effects: Record<string, AdminPlayerEffects>;
  history: AdminAbuseEntry[];
}

export const MAX_ADMIN_CASH = 100_000_000;

export function parseAdminAbuseAction(value: unknown): AdminAbuseAction {
  const invalid = () => { throw new Error('Tindakan Admin Abuse tidak valid.'); };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid();
  if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) return invalid();
  const input = value as Record<string, unknown>;
  const only = (...keys: string[]) => Object.keys(input).every(key => keys.includes(key));
  const target = typeof input.playerId === 'string' && input.playerId.length > 0 && input.playerId.length <= 80 && input.playerId.trim() === input.playerId;
  if (input.type === 'toggle') {
    if (!only('type', 'enabled') || typeof input.enabled !== 'boolean') return invalid();
    return { type: 'toggle', enabled: input.enabled };
  }
  if (!target) return invalid();
  const playerId = input.playerId as string;
  if (input.type === 'add_cash' || input.type === 'remove_cash') {
    if (!only('type', 'playerId', 'amount') || !Number.isSafeInteger(input.amount) || (input.amount as number) < 1 || (input.amount as number) > MAX_ADMIN_CASH) return invalid();
    return { type: input.type, playerId, amount: input.amount as number };
  }
  if (input.type === 'rig_dice') {
    if (!only('type', 'playerId', 'context', 'values') || !['movement', 'card', 'court', 'jail'].includes(input.context as string) || !Array.isArray(input.values)) return invalid();
    const required = input.context === 'movement' || input.context === 'jail' ? 2 : 1;
    const values = [...input.values];
    if (!(values.length === required || input.context === 'movement' && values.length === 3) || !values.every(die => Number.isInteger(die) && die >= 1 && die <= 6)) return invalid();
    return { type: 'rig_dice', playerId, context: input.context as AdminDiceContext, values };
  }
  if (['protect_tax', 'protect_cards', 'release_jail', 'skip_turn', 'clear_effects'].includes(input.type as string) && only('type', 'playerId')) {
    return { type: input.type as 'protect_tax' | 'protect_cards' | 'release_jail' | 'skip_turn' | 'clear_effects', playerId };
  }
  return invalid();
}
