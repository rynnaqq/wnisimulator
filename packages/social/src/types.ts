import type { GameView } from '../../game/src/types.ts';
import type { LobbyPlayer } from '../../protocol/src/index.ts';

export interface SocialUser { id: string; username: string }
export interface SocialFriend extends SocialUser { playing?: boolean }
export interface RoomInvite { id: string; roomCode: string; from: SocialUser; expiresAt: number }
export interface ChatMessage { id: string; sender: SocialUser; body: string; createdAt: number }
export interface SpectatorView {
  friend: SocialUser;
  matchId: string;
  revision: number;
  players: LobbyPlayer[];
  game: GameView;
}
export interface SocialState {
  friends: SocialFriend[];
  incoming: SocialUser[];
  outgoing: SocialUser[];
  invites: RoomInvite[];
  messages: ChatMessage[];
}
export type SocialEvent = 'state' | 'friend_request' | 'friend_respond' | 'friend_remove' | 'room_invite' | 'invite_dismiss' | 'chat_send' | 'spectate';
export interface SocialCommand { requestId: string; event: SocialEvent; payload?: Record<string, unknown> }
export interface SocialResponse {
  ok: boolean;
  error?: string;
  code?: 'VALIDATION' | 'INVALID_SESSION' | 'RATE_LIMITED' | 'RETRYABLE';
  state?: SocialState;
  spectator?: SpectatorView | null;
}
