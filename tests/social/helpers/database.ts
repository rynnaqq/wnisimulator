import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { asRole } from '../../accounts/helpers/database.ts';
import type { SocialResponse } from '../../../packages/social/src/types.ts';

export const A = '10000000-0000-4000-8000-000000000001';
export const B = '20000000-0000-4000-8000-000000000002';
export const C = '30000000-0000-4000-8000-000000000003';
export const D = '40000000-0000-4000-8000-000000000004';
export const A_SESSION = 'a0000000-0000-4000-8000-000000000001';
export const B_SESSION = 'b0000000-0000-4000-8000-000000000002';
export const C_SESSION = 'c0000000-0000-4000-8000-000000000003';
export const D_SESSION = 'd0000000-0000-4000-8000-000000000004';

async function migration(suffix: string): Promise<string> {
  const names = (await readdir(resolve('supabase/migrations'))).filter((name) => name.endsWith(suffix));
  if (names.length !== 1) throw new Error(`Expected one ${suffix} migration, found ${names.length}`);
  return readFile(resolve('supabase/migrations', names[0]), 'utf8');
}

export async function createSocialDatabase(): Promise<PGlite> {
  const db = new PGlite();
  try {
    await db.exec(await readFile(resolve('tests/cloud/fixtures/supabase-bootstrap.sql'), 'utf8'));
    await db.exec(`
      create table auth.users (
        id uuid primary key,
        email text,
        raw_user_meta_data jsonb not null default '{}'::jsonb,
        created_at timestamptz not null default pg_catalog.clock_timestamp(),
        last_sign_in_at timestamptz
      );
      create table auth.sessions (
        id uuid primary key,
        user_id uuid not null references auth.users(id) on delete cascade
      );
      revoke all on auth.users, auth.sessions from public, anon, authenticated, service_role;
      create function auth.jwt() returns jsonb language sql stable as $$
        select jsonb_build_object('session_id', current_setting('request.jwt.claim.session_id', true))
      $$;
    `);
    for (const suffix of [
      '_wni_multiplayer.sql', '_username_accounts.sql', '_accounts_rate_retention.sql',
      '_computer_players.sql', '_host_continuation.sql', '_admin_panel.sql', '_secret_admin_preferences.sql',
      '_remove_account_recovery.sql', '_social_features.sql',
      '_friend_spectating.sql',
    ]) {
      const sql = await migration(suffix);
      if (sql.trim()) await db.exec(sql);
    }
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

export async function resetSocialDatabase(db: PGlite): Promise<void> {
  await db.exec(`
    truncate table
      public.wni_room_views,
      wni_private.social_requests,
      wni_private.social_mutation_rate_limits,
      wni_private.social_chat_rate_limits,
      wni_private.social_chat_messages,
      wni_private.social_room_invites,
      wni_private.social_friendships,
      wni_private.members,
      wni_private.rooms,
      wni_private.account_access,
      auth.sessions,
      wni_private.account_recovery,
      auth.users
    cascade;

    insert into auth.users (id, email, raw_user_meta_data) values
      ('${A}', 'ayu@accounts.wni.invalid', '{"display_username":"AyU"}'),
      ('${B}', 'bima@accounts.wni.invalid', '{"display_username":"BiMa"}'),
      ('${C}', 'citra@accounts.wni.invalid', '{"display_username":"CiTrA"}'),
      ('${D}', 'dedi@accounts.wni.invalid', '{"display_username":"DEDI","is_admin":true}');
    insert into auth.sessions (id, user_id) values
      ('${A_SESSION}', '${A}'), ('${B_SESSION}', '${B}'),
      ('${C_SESSION}', '${C}'), ('${D_SESSION}', '${D}');
    insert into wni_private.account_recovery (username, user_id) values
      ('ayu', '${A}'), ('bima', '${B}'), ('citra', '${C}'), ('dedi', '${D}');
  `);
}

export async function social(
  db: PGlite,
  actor: string,
  sessionId: string,
  requestId: string,
  event: string,
  payload: Record<string, unknown> = {},
): Promise<SocialResponse> {
  return asRole(db, 'service_role', async () => {
    const result = await db.query<{ value: SocialResponse }>(
      `select public.wni_social_execute(
        $1::uuid, $2::uuid, $3::text, $4::text, $5::jsonb
      ) as value`,
      [actor, sessionId, requestId, event, JSON.stringify(payload)],
    );
    return result.rows[0].value;
  });
}

export async function spectate(
  db: PGlite,
  actor: string,
  sessionId: string,
  friendId: string,
  matchId: string | null = null,
): Promise<Record<string, unknown>> {
  return asRole(db, 'service_role', async () => {
    const result = await db.query<{ value: Record<string, unknown> }>(
      `select public.wni_spectate_friend(
        $1::uuid, $2::uuid, $3::uuid, $4::text
      ) as value`,
      [actor, sessionId, friendId, matchId],
    );
    return result.rows[0].value;
  });
}

export function roomRecord(
  players: Array<{ id: string; name: string; isBot?: boolean }>,
  status: 'lobby' | 'playing' | 'finished' | 'abandoned' = 'lobby',
  hostSeenAt = Date.now(),
) {
  return {
    code: 'ABC123', hostId: players[0]?.id ?? A, status, revision: 1,
    players: players.map((player, index) => ({
      ...player, character: index, ready: false,
      lastSeenAt: index === 0 ? hostSeenAt : Date.now(),
    })),
    game: null, createdAt: Date.now(), updatedAt: Date.now(),
  };
}

export async function seedRoom(
  db: PGlite,
  players: Array<{ id: string; name: string; isBot?: boolean }>,
  status: 'lobby' | 'playing' | 'finished' | 'abandoned' = 'lobby',
  hostSeenAt = Date.now(),
): Promise<void> {
  const record = roomRecord(players, status, hostSeenAt);
  await db.query(
    `insert into wni_private.rooms (code, revision, record) values ('ABC123', 1, $1::jsonb)`,
    [JSON.stringify(record)],
  );
  for (const player of players.filter((entry) => !entry.isBot)) {
    await db.query(`insert into wni_private.members (room_code, user_id) values ('ABC123', $1::uuid)`, [player.id]);
  }
}

