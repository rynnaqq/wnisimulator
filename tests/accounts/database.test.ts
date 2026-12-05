import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { asRole, createAccountDatabase, createLegacyAccountDatabase } from './helpers/database.ts';

const USER_A = '10000000-0000-4000-8000-000000000001';
const USER_B = '20000000-0000-4000-8000-000000000002';
const SESSION_A = 'a0000000-0000-4000-8000-000000000001';

interface AccountProfileResult {
  username: string;
  userId: string;
}

interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

let db: PGlite;

async function migration(suffix: string): Promise<string> {
  const migrationsDir = resolve('supabase/migrations');
  const names = (await readdir(migrationsDir)).filter(name => name.endsWith(suffix));
  if (names.length !== 1) throw new Error(`Expected one ${suffix} migration, found ${names.length}`);
  return readFile(resolve(migrationsDir, names[0]), 'utf8');
}

async function saveProfile(input: { username?: string; userId?: string } = {}): Promise<boolean> {
  const result = await asRole(db, 'service_role', () => db.query<{ saved: boolean }>(`
    select public.wni_accounts_save_profile($1::text, $2::uuid) as saved
  `, [input.username ?? 'ayu_01', input.userId ?? USER_A]));
  return result.rows[0].saved;
}

async function getProfile(username = 'ayu_01'): Promise<AccountProfileResult | null> {
  const result = await asRole(db, 'service_role', () => db.query<{ profile: AccountProfileResult | null }>(
    'select public.wni_accounts_get_profile($1::text) as profile',
    [username],
  ));
  return result.rows[0].profile;
}

async function rateLimit(bucket = 'register:127.0.0.1', limit = 2, windowSeconds = 60): Promise<RateLimitResult> {
  const result = await asRole(db, 'service_role', () => db.query<{ result: RateLimitResult }>(`
    select public.wni_accounts_rate_limit($1::text, $2::integer, $3::integer) as result
  `, [bucket, limit, windowSeconds]));
  return result.rows[0].result;
}

async function sessionActive(userId: string, sessionId: string): Promise<boolean> {
  const result = await asRole(db, 'service_role', () => db.query<{ active: boolean }>(`
    select public.wni_accounts_session_active($1::uuid, $2::uuid) as active
  `, [userId, sessionId]));
  return result.rows[0].active;
}

describe('username account database contract', () => {
  beforeAll(async () => {
    db = await createAccountDatabase();
    const retention = await migration('_accounts_rate_retention.sql');
    if (retention.trim()) await db.exec(retention);
  }, 30_000);

  beforeEach(async () => {
    await db.exec(`
      truncate table
        auth.sessions,
        auth.users,
        wni_private.account_recovery,
        wni_private.account_rate_limits
      cascade;

      insert into auth.users (id) values
        ('${USER_A}'::uuid),
        ('${USER_B}'::uuid);
    `);
  });

  afterAll(async () => {
    await db?.close();
  });

  it('exposes profile RPCs only to service_role and removes every recovery RPC', async () => {
    expect(await getProfile('missing')).toBeNull();
    await expect(asRole(db, 'anon', () => db.query(`select public.wni_accounts_get_profile('missing')`)))
      .rejects.toThrow(/permission denied/i);
    await expect(asRole(db, 'authenticated', () => db.query(`select public.wni_accounts_rate_limit('browser', 2, 60)`)))
      .rejects.toThrow(/permission denied/i);
    await expect(asRole(db, 'authenticated', () => db.query('select * from wni_private.account_recovery')))
      .rejects.toThrow(/permission denied/i);
    await expect(asRole(db, 'anon', () => db.query(`select public.wni_accounts_session_active('${USER_A}'::uuid, '${SESSION_A}'::uuid)`)))
      .rejects.toThrow(/permission denied/i);

    const routines = await db.query<{ get_recovery: string | null; save_recovery: string | null; claim_recovery: string | null }>(`
      select
        pg_catalog.to_regprocedure('public.wni_accounts_get_recovery(text)')::text as get_recovery,
        pg_catalog.to_regprocedure('public.wni_accounts_save_recovery(text,uuid,text,text,integer)')::text as save_recovery,
        pg_catalog.to_regprocedure('public.wni_accounts_claim_recovery(uuid,bigint)')::text as claim_recovery
    `);
    expect(routines.rows[0]).toEqual({ get_recovery: null, save_recovery: null, claim_recovery: null });
  });

  it('stores only one canonical username-to-user profile', async () => {
    await expect(saveProfile()).resolves.toBe(true);
    await expect(getProfile()).resolves.toEqual({ username: 'ayu_01', userId: USER_A });

    const columns = await db.query<{ column_name: string }>(`
      select column_name
      from information_schema.columns
      where table_schema = 'wni_private' and table_name = 'account_recovery'
      order by ordinal_position
    `);
    expect(columns.rows.map(({ column_name }) => column_name)).toEqual([
      'username', 'user_id', 'created_at', 'updated_at',
    ]);
  });

  it('migrates existing accounts in place without losing username, user id, or live-session eligibility', async () => {
    const legacy = await createLegacyAccountDatabase();
    try {
      await legacy.exec(`
        insert into auth.users (id) values ('${USER_A}'::uuid);
        insert into auth.sessions (id, user_id) values ('${SESSION_A}'::uuid, '${USER_A}'::uuid);
      `);
      await asRole(legacy, 'service_role', () => legacy.query(`
        select public.wni_accounts_save_recovery(
          'ayu_01', '${USER_A}'::uuid, '${'a'.repeat(32)}', '${'b'.repeat(64)}', 600000
        )
      `));

      await legacy.exec(await migration('_remove_account_recovery.sql'));
      const profile = await asRole(legacy, 'service_role', () => legacy.query<{ profile: AccountProfileResult }>(`
        select public.wni_accounts_get_profile('ayu_01') as profile
      `));
      expect(profile.rows[0].profile).toEqual({ username: 'ayu_01', userId: USER_A });
      const active = await asRole(legacy, 'service_role', () => legacy.query<{ active: boolean }>(`
        select public.wni_accounts_session_active('${USER_A}'::uuid, '${SESSION_A}'::uuid) as active
      `));
      expect(active.rows[0].active).toBe(true);
    } finally {
      await legacy.close();
    }
  });

  it.each([
    { label: 'short username', username: 'ab' },
    { label: 'noncanonical username', username: 'Ayu-01' },
  ])('rejects $label', async ({ username }) => {
    await expect(saveProfile({ username })).rejects.toThrow(/username_format/i);
  });

  it('never overwrites on username or user-id conflicts', async () => {
    expect(await saveProfile()).toBe(true);
    expect(await saveProfile({ userId: USER_B })).toBe(false);
    expect(await saveProfile({ username: 'different_user', userId: USER_A })).toBe(false);
    expect(await getProfile()).toEqual({ username: 'ayu_01', userId: USER_A });
    expect(await getProfile('different_user')).toBeNull();
  });

  it('cascades the private profile when its auth user is deleted', async () => {
    expect(await saveProfile()).toBe(true);
    await db.query('delete from auth.users where id = $1::uuid', [USER_A]);
    expect(await getProfile()).toBeNull();
  });

  it('counts blocked rate-limit attempts and resets an expired fixed window', async () => {
    expect(await rateLimit()).toEqual({ allowed: true, retryAfterSeconds: 0 });
    expect(await rateLimit()).toEqual({ allowed: true, retryAfterSeconds: 0 });
    const blocked = await rateLimit();
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);

    const count = await asRole(db, 'service_role', () => db.query<{ request_count: number }>(`
      select request_count from wni_private.account_rate_limits where bucket = 'register:127.0.0.1'
    `));
    expect(count.rows[0].request_count).toBe(3);

    await asRole(db, 'service_role', () => db.query(`
      update wni_private.account_rate_limits
      set window_started_at = pg_catalog.clock_timestamp() - interval '61 seconds'
      where bucket = 'register:127.0.0.1'
    `));
    expect(await rateLimit()).toEqual({ allowed: true, retryAfterSeconds: 0 });
  });

  it('prunes only the 100 oldest expired buckets while preserving active counters', async () => {
    await asRole(db, 'service_role', () => db.exec(`
      insert into wni_private.account_rate_limits (bucket, window_started_at, request_count)
      select 'old-' || pg_catalog.lpad(series::text, 3, '0'),
        pg_catalog.clock_timestamp() - interval '26 hours' + series * interval '1 second', 1
      from pg_catalog.generate_series(1, 105) as series;
      insert into wni_private.account_rate_limits (bucket, window_started_at, request_count) values
        ('recent-bucket', pg_catalog.clock_timestamp() - interval '30 seconds', 7),
        ('current-bucket', pg_catalog.clock_timestamp(), 3);
    `));

    expect(await rateLimit('recent-bucket', 10, 60)).toEqual({ allowed: true, retryAfterSeconds: 0 });
    const rows = await asRole(db, 'service_role', () => db.query<{ bucket: string; request_count: number }>(`
      select bucket, request_count from wni_private.account_rate_limits order by bucket
    `));
    expect(rows.rows.filter(({ bucket }) => bucket.startsWith('old-')).map(({ bucket }) => bucket))
      .toEqual(['old-101', 'old-102', 'old-103', 'old-104', 'old-105']);
    expect(rows.rows).toContainEqual({ bucket: 'recent-bucket', request_count: 8 });
    expect(rows.rows).toContainEqual({ bucket: 'current-bucket', request_count: 3 });
  });

  it.each([
    { limit: 0, window: 60, error: /p_limit must be between/i },
    { limit: 1001, window: 60, error: /p_limit must be between/i },
    { limit: 1, window: 59, error: /p_window_seconds must be between/i },
    { limit: 1, window: 86401, error: /p_window_seconds must be between/i },
  ])('rejects rate-limit bounds $limit/$window', async ({ limit, window, error }) => {
    await expect(rateLimit('bounded', limit, window)).rejects.toThrow(error);
  });

  it('requires both a profile and the exact live auth session', async () => {
    await db.query('insert into auth.sessions (id, user_id) values ($1::uuid, $2::uuid)', [SESSION_A, USER_A]);
    expect(await sessionActive(USER_A, SESSION_A)).toBe(false);
    expect(await saveProfile()).toBe(true);
    expect(await sessionActive(USER_A, SESSION_A)).toBe(true);
    expect(await sessionActive(USER_B, SESSION_A)).toBe(false);
    await db.query('delete from auth.sessions where id = $1::uuid', [SESSION_A]);
    expect(await sessionActive(USER_A, SESSION_A)).toBe(false);
  });
});
