import type { AccountProfile, AccountStore, RateDecision } from '../../../packages/accounts/src/types.ts';
import type { RpcClient } from '../game/rpc-store.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function call(client: RpcClient, name: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await client.rpc(name, args);
  // Do not propagate SDK/database messages that might contain sensitive data.
  if (error) throw new Error('Account database operation failed');
  return data;
}

export class SupabaseAccountStore implements AccountStore {
  constructor(private readonly client: RpcClient) {}

  async getProfile(username: string): Promise<AccountProfile | null> {
    const value = await call(this.client, 'wni_accounts_get_profile', { p_username: username });
    if (value === null) return null;
    if (!object(value) || value.username !== username || typeof value.userId !== 'string' || !UUID.test(value.userId)) {
      throw new Error('Invalid private account profile');
    }
    return value as unknown as AccountProfile;
  }

  async saveProfile(profile: AccountProfile): Promise<boolean> {
    const value = await call(this.client, 'wni_accounts_save_profile', {
      p_username: profile.username, p_user_id: profile.userId,
    });
    if (typeof value !== 'boolean') throw new Error('Invalid account profile result');
    return value;
  }

  async rateLimit(bucket: string, limit: number, windowSeconds: number): Promise<RateDecision> {
    const value = await call(this.client, 'wni_accounts_rate_limit', { p_bucket: bucket, p_limit: limit, p_window_seconds: windowSeconds });
    if (!object(value) || typeof value.allowed !== 'boolean' || !Number.isInteger(value.retryAfterSeconds) || Number(value.retryAfterSeconds) < 0 || Number(value.retryAfterSeconds) > windowSeconds) throw new Error('Invalid account rate limit result');
    return value as unknown as RateDecision;
  }
}

/** Only call with claims already verified by the user-authenticated middleware. */
export async function activeManagedSession(client: RpcClient, actor: unknown, sessionId: unknown): Promise<boolean> {
  if (typeof actor !== 'string' || typeof sessionId !== 'string' || !UUID.test(actor) || !UUID.test(sessionId)) return false;
  const value = await call(client, 'wni_accounts_session_active', { p_user_id: actor, p_session_id: sessionId });
  if (typeof value !== 'boolean') throw new Error('Invalid managed session result');
  return value;
}
