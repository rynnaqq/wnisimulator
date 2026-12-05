import type { GameAction, GameView } from '../../game/src/types.ts';
export interface LobbyPlayer {
  id: string; name: string; character: number; ready: boolean; connected: boolean; isBot?: boolean;
  /** Public cosmetic badge only; absence never determines authorization. */
  isAdmin?: boolean;
}
export interface RoomView {
  code: string; hostId: string; status: 'lobby' | 'playing' | 'finished' | 'abandoned';
  players: LobbyPlayer[]; myPlayerId: string; game: GameView | null;
  /** Monotonic room revision used by the Supabase transport, including rematches. */
  revision?: number;
  /** Server deadline for the next computer decision; contains no hidden game data. */
  botActionAt?: number;
}
export interface Session { code: string; playerId: string; token: string }
export interface RoomClosure { code: string; reason: 'host_left' | 'host_timeout' | 'host_closed' | 'expired' | 'admin_closed' }
export interface ServerResponse { ok: boolean; error?: string; code?: 'INVALID_SESSION' | 'RETRYABLE' | 'VALIDATION'; room?: RoomView; session?: Session; closed?: RoomClosure }
export interface CommandEnvelope { requestId: string; version: number; action: GameAction }
export interface ClientToServerEvents {
  'room:create': (data: { name: string; character: number; bots?: number }, ack: (response: ServerResponse) => void) => void;
  'room:join': (data: { code: string; name: string; character: number }, ack: (response: ServerResponse) => void) => void;
  'room:resume': (data: Session, ack: (response: ServerResponse) => void) => void;
  'room:ready': (data: { ready: boolean }, ack: (response: ServerResponse) => void) => void;
  'room:start': (data: { firstPlayerId?: string }, ack: (response: ServerResponse) => void) => void;
  'room:add-bot': (data: { character?: number }, ack: (response: ServerResponse) => void) => void;
  'room:remove-bot': (data: { playerId: string }, ack: (response: ServerResponse) => void) => void;
  'room:leave': (ack: (response: ServerResponse) => void) => void;
  'room:rematch': (ack: (response: ServerResponse) => void) => void;
  'room:abandon': (ack: (response: ServerResponse) => void) => void;
  'game:action': (data: CommandEnvelope, ack: (response: ServerResponse) => void) => void;
}
export interface ServerToClientEvents { 'room:state': (room: RoomView) => void; 'room:error': (message: string) => void; 'room:closed': (closed: RoomClosure) => void }
