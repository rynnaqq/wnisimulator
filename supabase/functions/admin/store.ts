import type {
  AdminAccess,
  AdminBroadcast,
  AdminCardOverride,
  AdminDashboard,
  BroadcastTone,
  CardCopies,
  CardCopy,
} from '../../../packages/admin/src/types.ts';
import type { RpcClient, RpcErrorLike } from '../game/rpc-store.ts';

export type AdminRpcStatus = 'ok' | 'invalid_session' | 'forbidden' | 'validation' | 'conflict' | 'limited';
export interface AdminRpcResult {
  status: AdminRpcStatus;
  dashboard?: AdminDashboard;
  cardOverride?: AdminCardOverride;
  access?: AdminAccess;
  broadcast?: AdminBroadcast;
  broadcasts?: AdminBroadcast[];
}

export interface AdminStore {
  access(actor: string, sessionId: string): Promise<AdminAccess | null>;
  cardCopies(): Promise<CardCopies>;
  rateLimit(actor: string, sessionId: string, mutation: boolean, requireAdmin: boolean): Promise<AdminRpcStatus>;
  dashboard(actor: string, sessionId: string, userQuery: string, roomQuery: string, usersPage: number, roomsPage: number): Promise<AdminRpcResult>;
  setSuspended(actor: string, sessionId: string, userId: string, suspended: boolean): Promise<AdminRpcResult>;
  closeRoom(actor: string, sessionId: string, code: string, revision: number): Promise<AdminRpcResult>;
  saveCard(actor: string, sessionId: string, cardId: string, copy: CardCopy | null, revision: number): Promise<AdminRpcResult>;
  setBadgeVisibility(actor: string, sessionId: string, showAdminBadge: boolean): Promise<AdminRpcResult>;
  listBroadcasts(actor: string, sessionId: string): Promise<AdminRpcResult>;
  sendBroadcast(actor: string, sessionId: string, title: string, message: string, tone: BroadcastTone, durationMinutes: number): Promise<AdminRpcResult>;
  cancelBroadcast(actor: string, sessionId: string, id: number): Promise<AdminRpcResult>;
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function rpcFailure(_name: string, _error: RpcErrorLike): Error {
  return new Error('Admin database operation failed');
}

function result(value: unknown): AdminRpcResult {
  if (!object(value) || !['ok', 'invalid_session', 'forbidden', 'validation', 'conflict', 'limited'].includes(String(value.status))) {
    throw new Error('Invalid admin database response');
  }
  return value as unknown as AdminRpcResult;
}

export class SupabaseAdminStore implements AdminStore {
  constructor(private readonly client: RpcClient) {}

  private async call(name: string, args?: Record<string, unknown>): Promise<unknown> {
    const { data, error } = await this.client.rpc(name, args);
    if (error) throw rpcFailure(name, error);
    return data;
  }

  async access(actor: string, sessionId: string): Promise<AdminAccess | null> {
    const value = await this.call('wni_admin_access', { p_user_id: actor, p_session_id: sessionId });
    if (value === null) return null;
    if (!object(value) || typeof value.isAdmin !== 'boolean' || typeof value.suspended !== 'boolean' || typeof value.showAdminBadge !== 'boolean') {
      throw new Error('Invalid admin access response');
    }
    return value as unknown as AdminAccess;
  }

  async cardCopies(): Promise<CardCopies> {
    const value = await this.call('wni_card_copies');
    if (!object(value)) throw new Error('Invalid card copies response');
    return value as CardCopies;
  }

  async rateLimit(actor: string, sessionId: string, mutation: boolean, requireAdmin: boolean): Promise<AdminRpcStatus> {
    return result(await this.call('wni_admin_rate_limit', {
      p_actor: actor, p_session_id: sessionId, p_mutation: mutation, p_require_admin: requireAdmin,
    })).status;
  }

  async dashboard(actor: string, sessionId: string, userQuery: string, roomQuery: string, usersPage: number, roomsPage: number): Promise<AdminRpcResult> {
    return result(await this.call('wni_admin_dashboard', {
      p_actor: actor, p_session_id: sessionId, p_user_query: userQuery, p_room_query: roomQuery,
      p_users_page: usersPage, p_rooms_page: roomsPage,
    }));
  }

  async setSuspended(actor: string, sessionId: string, userId: string, suspended: boolean): Promise<AdminRpcResult> {
    return result(await this.call('wni_admin_set_suspended', {
      p_actor: actor, p_session_id: sessionId, p_target: userId, p_suspended: suspended,
    }));
  }

  async closeRoom(actor: string, sessionId: string, code: string, revision: number): Promise<AdminRpcResult> {
    return result(await this.call('wni_admin_close_room', {
      p_actor: actor, p_session_id: sessionId, p_code: code, p_revision: revision,
    }));
  }

  async saveCard(actor: string, sessionId: string, cardId: string, copy: CardCopy | null, revision: number): Promise<AdminRpcResult> {
    return result(await this.call('wni_admin_save_card', {
      p_actor: actor, p_session_id: sessionId, p_card_id: cardId, p_copy: copy, p_revision: revision,
    }));
  }

  async setBadgeVisibility(actor: string, sessionId: string, showAdminBadge: boolean): Promise<AdminRpcResult> {
    return result(await this.call('wni_admin_set_badge_visibility', {
      p_actor: actor, p_session_id: sessionId, p_show_admin_badge: showAdminBadge,
    }));
  }

  async listBroadcasts(actor: string, sessionId: string): Promise<AdminRpcResult> {
    return result(await this.call('wni_admin_list_broadcasts', {
      p_actor: actor, p_session_id: sessionId,
    }));
  }

  async sendBroadcast(
    actor: string,
    sessionId: string,
    title: string,
    message: string,
    tone: BroadcastTone,
    durationMinutes: number,
  ): Promise<AdminRpcResult> {
    return result(await this.call('wni_admin_send_broadcast', {
      p_actor: actor,
      p_session_id: sessionId,
      p_title: title,
      p_message: message,
      p_tone: tone,
      p_duration_minutes: durationMinutes,
    }));
  }

  async cancelBroadcast(actor: string, sessionId: string, id: number): Promise<AdminRpcResult> {
    return result(await this.call('wni_admin_cancel_broadcast', {
      p_actor: actor, p_session_id: sessionId, p_id: id,
    }));
  }
}
