import type { Card } from '../../game/src/types.ts';
import type { RoomView } from '../../protocol/src/index.ts';

export interface AdminAccess {
  isAdmin: boolean;
  suspended: boolean;
  showAdminBadge: boolean;
}

export type CardCopy = Pick<Card, 'title' | 'text' | 'tag' | 'icon' | 'sourceNote'>;
export type CardCopies = Record<string, CardCopy>;

export interface AdminUser {
  id: string;
  username: string;
  displayName: string;
  createdAt: number;
  lastSignInAt: number | null;
  isAdmin: boolean;
  suspended: boolean;
}

export interface AdminRoom {
  code: string;
  hostName: string | null;
  status: RoomView['status'];
  playerCount: number;
  humanCount: number;
  botCount: number;
  revision: number;
  createdAt: number;
  updatedAt: number;
}

export interface AdminCardOverride {
  cardId: string;
  copy: CardCopy | null;
  revision: number;
  updatedAt: number;
}

export interface AdminDashboard {
  stats: {
    users: number;
    activeRooms: number;
    playingRooms: number;
    suspendedUsers: number;
  };
  users: AdminUser[];
  rooms: AdminRoom[];
  userPage: AdminPage;
  roomPage: AdminPage;
  cardOverrides: AdminCardOverride[];
}

export interface AdminPage {
  page: number;
  pageSize: number;
  total: number;
}

export type BroadcastTone = 'info' | 'highlight' | 'warning';

export interface AdminBroadcast {
  id: number;
  title: string;
  message: string;
  tone: BroadcastTone;
  senderName: string;
  createdAt: number;
  expiresAt: number;
  cancelledAt: number | null;
}

export interface AdminResponse {
  ok: boolean;
  error?: string;
  code?: 'INVALID_SESSION' | 'FORBIDDEN' | 'VALIDATION' | 'CONFLICT' | 'RETRYABLE';
  access?: AdminAccess;
  cardCopies?: CardCopies;
  dashboard?: AdminDashboard;
  cardOverride?: AdminCardOverride;
  broadcast?: AdminBroadcast;
  broadcasts?: AdminBroadcast[];
}
