import type { GameState } from '../../game/src/types.ts';
import type { RoomClosure, RoomView, ServerResponse } from '../../protocol/src/index.ts';

/** Private server state. Never return this object to the browser. */
export interface CloudPlayer {
  id: string;
  name: string;
  character: number;
  ready: boolean;
  lastSeenAt: number;
  isBot?: boolean;
  /** Trusted server role, never accepted from a room command. */
  isAdmin?: boolean;
  /** Cosmetic public badge preference; never grants privileged access. */
  showAdminBadge?: boolean;
}
export interface CloudRoom {
  code: string;
  hostId: string;
  status: RoomView['status'];
  players: CloudPlayer[];
  game: GameState | null;
  revision: number;
  createdAt: number;
  updatedAt: number;
  closedReason?: RoomClosure['reason'];
  nextBotActionAt?: number;
}
export interface CloudCommand {
  event: string;
  requestId: string;
  code?: string;
  payload?: unknown;
}
export interface SavedRequest { fingerprint: string; response: ServerResponse }
export interface Projection { user_id: string; room_code: string; revision: number; view: RoomView }
export interface CommitInput {
  actor: string;
  requestId: string;
  fingerprint: string;
  expectedRevision: number;
  record: CloudRoom;
  views: Projection[];
  response: ServerResponse;
}
export type CommitResult =
  | { status: 'committed' }
  | { status: 'duplicate'; response: ServerResponse; fingerprint: string }
  | { status: 'conflict' | 'seat_conflict' | 'request_mismatch' };
export interface CloudStore {
  findRoom(userId: string): Promise<string | null>;
  loadRoom(code: string): Promise<CloudRoom | null>;
  readRequest(userId: string, requestId: string): Promise<SavedRequest | null>;
  commit(input: CommitInput): Promise<CommitResult>;
  rateLimit(userId: string): Promise<boolean>;
}
