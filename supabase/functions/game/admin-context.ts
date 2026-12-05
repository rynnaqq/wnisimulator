import type { AdminAccess, CardCopies } from '../../../packages/admin/src/types.ts';
import type { RpcClient } from './rpc-store.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function verifiedAccess(client: RpcClient, actor: unknown, session: unknown): Promise<AdminAccess | null> {
  if (typeof actor !== 'string' || typeof session !== 'string' || !UUID.test(actor) || !UUID.test(session)) return null;
  const { data, error } = await client.rpc('wni_admin_access', { p_user_id: actor, p_session_id: session });
  if (error) throw new Error('Account access unavailable');
  if (data === null) return null;
  if (typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid account access');
  const access = data as Record<string, unknown>;
  if (typeof access.isAdmin !== 'boolean' || typeof access.suspended !== 'boolean' || typeof access.showAdminBadge !== 'boolean') throw new Error('Invalid account access');
  return data as AdminAccess;
}

export async function publishedCardCopies(client: RpcClient): Promise<CardCopies> {
  const { data, error } = await client.rpc('wni_card_copies');
  if (error || !data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Card catalog unavailable');
  return data as CardCopies;
}
