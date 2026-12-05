import type { AdminAbuseState } from './admin-abuse.ts';

export type PlayerStatus = 'active' | 'bankrupt';
export type TileKind = 'start' | 'property' | 'takdir' | 'musibah' | 'toll' | 'tax' | 'pertamina' | 'court' | 'jail' | 'pungli';
export type DeckKind = 'takdir' | 'musibah';
export type SourceKind = 'pdf' | 'reconstruction' | 'original';

export interface Tile {
  id: string; name: string; kind: TileKind; group?: string; color: string;
  price?: number; rents?: [number, number, number]; buildCost?: number; upgradeCost?: number;
  icon: string; source: SourceKind; description: string;
  city?: CityProfile;
}

/** Official city identity and the published wage reference saved with a match. */
export interface CityProfile {
  regionCode: string; name: string; provinceCode: string; provinceName: string;
  group: string; color: string; year: number; wage: number; wageType: 'UMK' | 'UMP';
  sourceUrl: string; sourceTitle: string; referenceNote?: string;
  localityType?: 'kota' | 'kota-administrasi';
}
export type PropertyCities = Record<string, CityProfile>;

/** Public city values fixed by the authoritative server at the start of a match. */
export type PropertyEconomy = Record<string, {
  price: number; rents: [number, number, number]; buildCost: number; upgradeCost: number;
}>;

export interface CreateGameOptions {
  /** Opt in at authoritative match creation; omitted for legacy/reference-price games. */
  randomizePropertyEconomy?: boolean;
}

export type Effect =
  | { type: 'gain'; amount: number; from?: 'state' | 'each' }
  | { type: 'pay'; amount: number; to?: 'state' | 'each' | 'player'; playerId?: string }
  | { type: 'pay_percent'; percent: number }
  | { type: 'move'; target: string; resolve?: boolean }
  | { type: 'skip'; turns: number }
  | { type: 'hold'; card: 'shield' | 'dukun' | 'heir' }
  | { type: 'reverse'; rounds: number }
  | { type: 'build_ban'; rounds: number }
  | { type: 'seize'; scope: 'self' | 'all'; which: 'empty' | 'most_expensive'; toll?: boolean }
  | { type: 'steal' }
  | { type: 'free_build'; level: 1 | 2 }
  | { type: 'remove_house' }
  | { type: 'swap_positions' }
  | { type: 'swap_player' }
  | { type: 'bekasi' }
  | { type: 'choice'; options: { id: string; label: string; description: string; effects: Effect[] }[] }
  | { type: 'roll'; outcomes: { values: number[]; text: string; effects: Effect[] }[] };

export interface Card {
  id: string; deck: DeckKind; title: string; text: string; tag: string; icon: string;
  stop: boolean; source: SourceKind; sourceNote: string; effects: Effect[];
  /** Direction of the scenario for the player drawing it; lookup is independent of deck. */
  sentiment?: 'negative' | 'positive';
  /** References to the edition's bibliography, not claims that fictional card events occurred. */
  newsSourceIds?: string[];
}

/** Published editorial fields; game effects always come from the built-in rules. */
export type CardCopy = Pick<Card, 'title' | 'text' | 'tag' | 'icon' | 'sourceNote'>;
export type CardCopies = Record<string, CardCopy>;

export interface PlayerSeed { id: string; name: string; character: number }
export interface Player extends PlayerSeed {
  cash: number; position: number; laps: number; status: PlayerStatus;
  jailed: boolean; jailAttempts: number; bekasiReturn: number | null; skipTurns: number;
  hand: string[];
}
export interface PropertyState { ownerId: string | null; level: 0 | 1 | 2; toll: boolean }
export interface RentPayment {
  playerId: string; tileId: string; tileName: string; ownerId: string; ownerName: string;
  creditorId: string; creditorName: string; amount: number;
}
export interface LandingNotice {
  id: number; turn: number; playerId: string; tileId: string; tileName: string; description: string;
}
export interface GameLog { id: number; turn: number; text: string; kind: 'info' | 'money' | 'card' | 'danger' | 'success'; adminOnly?: boolean }
/** Public draws and resolved dice, retained across automatic turn transitions. */
export type GameFeedbackEvent = { id: number; turn: number; playerId: string } & (
  | { kind: 'card_drawn'; cardId: string; blockedByAdmin?: boolean }
  | { kind: 'dice_rolled'; context: 'card' | 'court' | 'jail'; values: number[]; cardId?: string; outcome?: string }
);
export interface GameAction {
  type: string; tileId?: string; cardId?: string; playerId?: string; optionId?: string; index?: number; value?: number;
}
export interface DecisionOption {
  id: string; label: string; description?: string; action: GameAction; tone?: 'primary' | 'danger' | 'neutral';
}
export interface GameDecision {
  kind: 'roll' | 'dice' | 'building' | 'buy' | 'rent' | 'card' | 'choice' | 'court' | 'jail' | 'quiz' | 'liquidate' | 'target' | 'end';
  playerId: string; title: string; description: string; options: DecisionOption[];
}
/** Authoritative challenge: its shuffled answer mapping is never projected to a client. */
export interface JailQuizChallenge {
  id: string; playerId: string; questionId: string; order: number[]; startedAt: number; expiresAt: number;
}
export interface JailQuizView {
  id: string; playerId: string; question: string; options: { id: string; label: string }[];
  attempt: number; maxAttempts: number; timeLimitSeconds: number; expiresAt: number; serverNow: number;
}
export interface JailQuizResult {
  id: string; playerId: string; outcome: 'correct' | 'wrong' | 'timeout'; attemptsUsed: number;
  correctAnswer: string; source: { title: string; url: string }; exhausted: boolean; penalty: number;
}
export interface QueuedEffect { playerId: string; effect: Effect; cardId?: string }
export interface PendingContext {
  type: 'landing' | 'card_roll' | 'choice' | 'target' | 'free_build' | 'remove_house' | 'end_turn';
  cardId?: string; effect?: Effect; tileId?: string;
}
export interface GameState {
  rent?: RentPayment;
  landings?: LandingNotice[];
  jailQuiz?: JailQuizChallenge;
  jailQuizSeen?: Record<string, string[]>;
  jailQuizResult?: JailQuizResult;
  jailQuizResults?: Record<string, JailQuizResult>;
  adminAbuse?: AdminAbuseState;
  /** Absent in older persisted matches, which retain the reference city values. */
  propertyEconomy?: PropertyEconomy;
  propertyCities?: PropertyCities;
  /** Snapshot at match start so later edits cannot change an ongoing match. */
  cardCopies?: CardCopies;
  ruleset: string; version: number; status: 'playing' | 'finished'; matchId?: string; players: Player[]; turnIndex: number;
  turn: number; round: number; stateCash: number; properties: Record<string, PropertyState>;
  decks: Record<DeckKind, string[]>; discards: Record<DeckKind, string[]>; stopActive: boolean;
  stopDecks: Record<DeckKind, string[]>;
  direction: 1 | -1; reverseTurns: number; buildBanTurns: number; dice: number[];
  decision: GameDecision; queue: QueuedEffect[]; log: GameLog[];
  /** Optional for persisted games created before the public feedback journal. */
  events?: GameFeedbackEvent[];
  lastCard: { cardId: string; playerId: string; die?: number; outcome?: string; blockedByAdmin?: boolean } | null;
  pendingMove: number; pendingDoubles: boolean; activeCardId: string | null;
  pendingContext: PendingContext | null; builtThisWindow: string[];
  debt: { playerId: string; creditorId: string; amount: number; reason: string; cardId?: string } | null;
  winnerId: string | null; eliminated: string[];
}
export interface PublicPlayer extends Omit<Player, 'hand'> { handCount: number }
export interface GameView {
  rent?: RentPayment;
  landings?: LandingNotice[];
  /** Only the challenged player receives the question, choices, and their last result. */
  jailQuiz?: JailQuizView;
  jailQuizResult?: JailQuizResult;
  adminAbuse?: AdminAbuseState;
  /** Effective direction per player, without revealing why a direction differs. */
  movementDirections?: Record<string, 1 | -1>;
  propertyEconomy?: PropertyEconomy;
  propertyCities?: PropertyCities;
  cardCopies?: CardCopies;
  ruleset: string; version: number; status: 'playing' | 'finished'; matchId?: string; players: PublicPlayer[];
  turnIndex: number; turn: number; round: number; stateCash: number;
  properties: Record<string, PropertyState>; stopActive: boolean; direction: 1 | -1;
  reverseTurns: number; buildBanTurns: number; dice: number[];
  decision: GameDecision; log: GameLog[]; lastCard: GameState['lastCard'];
  events?: GameFeedbackEvent[];
  debt: GameState['debt']; winnerId: string | null; eliminated: string[]; ownHand: string[];
}
