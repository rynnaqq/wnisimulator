import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { asRole, createAccountDatabase } from '../accounts/helpers/database.ts';

const ADMIN = '10000000-0000-4000-8000-000000000001';
const PLAYER = '20000000-0000-4000-8000-000000000002';
const OTHER_ADMIN = '30000000-0000-4000-8000-000000000003';
const ADMIN_SESSION = 'a0000000-0000-4000-8000-000000000001';
const PLAYER_SESSION = 'b0000000-0000-4000-8000-000000000002';
const OTHER_SESSION = 'c0000000-0000-4000-8000-000000000003';

let db: PGlite;

async function migration(suffix: string): Promise<string> {
  const names = (await readdir(resolve('supabase/migrations')))
    .filter((name) => name.endsWith(suffix));
  if (names.length !== 1) throw new Error(`Expected one ${suffix} migration, found ${names.length}`);
  return readFile(resolve('supabase/migrations', names[0]), 'utf8');
}

async function rpc<T>(sql: string, values: unknown[] = []): Promise<T> {
  const result = await asRole(db, 'service_role', () => db.query<{ value: T }>(sql, values));
  return result.rows[0].value;
}

function roomRecord(revision = 1) {
  return {
    code: 'ABC123', hostId: PLAYER, status: 'playing', revision,
    players: [
      { id: PLAYER, name: 'Warga_Dua', character: 0, ready: true, lastSeenAt: Date.now() },
      { id: '40000000-0000-4000-8000-000000000004', name: 'Komputer', character: 1, ready: true, lastSeenAt: Date.now(), isBot: true },
    ],
    game: { private: 'state' }, nextBotActionAt: Date.now(), createdAt: Date.now(), updatedAt: Date.now(),
  };
}

function activeAdminRecord() {
  const record = roomRecord();
  return {
    ...record,
    players: [...record.players, { id: ADMIN, name: 'Admin', character: 2, ready: true, lastSeenAt: Date.now() }],
    game: { status: 'playing', players: [{ id: ADMIN, status: 'active' }, { id: PLAYER, status: 'active' }] },
  };
}

async function seedAdminProjection(view: unknown) {
  await db.query(`insert into wni_private.rooms (code, revision, record) values ('ABC123', 1, $1::jsonb)`, [JSON.stringify(activeAdminRecord())]);
  await db.query(`insert into wni_private.members (room_code, user_id) values ('ABC123', $1::uuid)`, [ADMIN]);
  await db.query(`insert into public.wni_room_views (user_id, room_code, revision, view) values ($1, 'ABC123', 1, $2::jsonb)`, [ADMIN, JSON.stringify(view)]);
  await db.query(`select pg_catalog.set_config('request.jwt.claim.sub', $1, false)`, [ADMIN]);
  await db.query(`select pg_catalog.set_config('request.jwt.claim.session_id', $1, false)`, [ADMIN_SESSION]);
}

describe('admin database security contract', () => {
  beforeAll(async () => {
    db = await createAccountDatabase();
    await db.exec(`
      create function auth.jwt() returns jsonb language sql stable as $$
        select jsonb_build_object('session_id', current_setting('request.jwt.claim.session_id', true))
      $$;
      alter table auth.users
        add column email text,
        add column raw_user_meta_data jsonb not null default '{}'::jsonb,
        add column created_at timestamptz not null default pg_catalog.clock_timestamp(),
        add column last_sign_in_at timestamptz;
    `);
    for (const suffix of ['_accounts_rate_retention.sql', '_computer_players.sql', '_admin_panel.sql', '_secret_admin_preferences.sql', '_admin_broadcasts.sql']) {
      const sql = await migration(suffix);
      if (sql.trim()) await db.exec(sql);
    }
  }, 30_000);

  beforeEach(async () => {
    await db.exec(`
      truncate table
        public.wni_broadcasts,
        public.wni_room_views,
        wni_private.members,
        wni_private.rooms,
        wni_private.admin_audit_log,
        wni_private.admin_rate_limits,
        wni_private.card_overrides,
        wni_private.account_access,
        auth.sessions,
        wni_private.account_recovery,
        auth.users
      cascade;

      insert into auth.users (id, email, raw_user_meta_data, created_at, last_sign_in_at) values
        ('${ADMIN}', 'admin@accounts.wni.invalid', '{"display_username":"Admin_Asli","is_admin":false}', pg_catalog.clock_timestamp() - interval '3 days', pg_catalog.clock_timestamp()),
        ('${PLAYER}', 'warga_dua@accounts.wni.invalid', '{"display_username":"Warga_Dua","is_admin":true}', pg_catalog.clock_timestamp() - interval '2 days', null),
        ('${OTHER_ADMIN}', 'admin_lain@accounts.wni.invalid', '{"display_username":"Admin_Lain"}', pg_catalog.clock_timestamp() - interval '1 day', null);

      insert into auth.sessions (id, user_id) values
        ('${ADMIN_SESSION}', '${ADMIN}'), ('${PLAYER_SESSION}', '${PLAYER}'), ('${OTHER_SESSION}', '${OTHER_ADMIN}');

      insert into wni_private.account_recovery (username, user_id) values
        ('admin_asli', '${ADMIN}'),
        ('warga_dua', '${PLAYER}'),
        ('admin_lain', '${OTHER_ADMIN}');

      insert into wni_private.account_access (user_id, role) values
        ('${ADMIN}', 'admin'), ('${OTHER_ADMIN}', 'admin');
    `);
  });

  afterAll(async () => { await db?.close(); });

  it('denies browser roles and ignores forged user metadata for authorization', async () => {
    await expect(asRole(db, 'anon', () => db.query(`select public.wni_admin_access('${ADMIN}', '${ADMIN_SESSION}')`)))
      .rejects.toThrow(/permission denied/i);
    await expect(asRole(db, 'authenticated', () => db.query('select * from wni_private.account_access')))
      .rejects.toThrow(/permission denied/i);
    await expect(asRole(db, 'authenticated', () => db.query('select public.wni_card_copies()')))
      .rejects.toThrow(/permission denied/i);

    expect(await rpc<{ isAdmin: boolean; suspended: boolean; showAdminBadge: boolean }>(
      `select public.wni_admin_access($1::uuid, $2::uuid) as value`, [PLAYER, PLAYER_SESSION],
    )).toEqual({ isAdmin: false, suspended: false, showAdminBadge: true });
  });

  it('requires a live managed session and blocks suspended game sessions', async () => {
    expect(await rpc(`select public.wni_admin_access($1::uuid, $2::uuid) as value`, [ADMIN, PLAYER_SESSION])).toBeNull();
    await db.query(`update wni_private.account_access set suspended = true where user_id = '${ADMIN}'`);
    expect(await rpc(`select public.wni_accounts_session_active($1::uuid, $2::uuid) as value`, [ADMIN, ADMIN_SESSION])).toBe(false);
    expect(await rpc(`select public.wni_admin_access($1::uuid, $2::uuid) as value`, [ADMIN, ADMIN_SESSION]))
      .toEqual({ isAdmin: true, suspended: true, showAdminBadge: true });
    await db.query(`delete from auth.sessions where id = '${ADMIN_SESSION}'`);
    expect(await rpc(`select public.wni_admin_access($1::uuid, $2::uuid) as value`, [ADMIN, ADMIN_SESSION])).toBeNull();
  });

  it('stores badge visibility privately and rejects forged, revoked, non-admin, and invalid updates', async () => {
    expect(await rpc(`select public.wni_admin_access($1::uuid,$2::uuid) as value`, [ADMIN, ADMIN_SESSION]))
      .toEqual({ isAdmin: true, suspended: false, showAdminBadge: true });
    expect(await rpc(`select public.wni_admin_set_badge_visibility($1::uuid,$2::uuid,false) as value`, [ADMIN, ADMIN_SESSION]))
      .toEqual({ status: 'ok', access: { isAdmin: true, suspended: false, showAdminBadge: false } });
    expect(await rpc(`select public.wni_admin_access($1::uuid,$2::uuid) as value`, [ADMIN, ADMIN_SESSION]))
      .toEqual({ isAdmin: true, suspended: false, showAdminBadge: false });
    expect((await rpc<{ status: string }>(`select public.wni_admin_set_badge_visibility($1::uuid,$2::uuid,false) as value`, [PLAYER, PLAYER_SESSION])).status).toBe('forbidden');
    expect((await rpc<{ status: string }>(`select public.wni_admin_set_badge_visibility($1::uuid,$2::uuid,false) as value`, [ADMIN, PLAYER_SESSION])).status).toBe('invalid_session');
    expect((await rpc<{ status: string }>(`select public.wni_admin_set_badge_visibility($1::uuid,$2::uuid,null) as value`, [ADMIN, ADMIN_SESSION])).status).toBe('validation');
    await db.query(`delete from auth.sessions where id = '${ADMIN_SESSION}'`);
    expect((await rpc<{ status: string }>(`select public.wni_admin_set_badge_visibility($1::uuid,$2::uuid,true) as value`, [ADMIN, ADMIN_SESSION])).status).toBe('invalid_session');
    await expect(asRole(db, 'authenticated', () => db.query(`select public.wni_admin_set_badge_visibility('${ADMIN}','${ADMIN_SESSION}',true)`)))
      .rejects.toThrow(/permission denied/i);
  });

  it('publishes badge changes to every room seat without changing game state or admin rights', async () => {
    const record = roomRecord();
    record.players.push({ id: ADMIN, name: 'Admin', character: 2, ready: true, lastSeenAt: Date.now() });
    await db.query(`insert into wni_private.rooms (code, revision, record) values ('ABC123', 1, $1::jsonb)`, [JSON.stringify(record)]);
    const players = [{ id: ADMIN, isAdmin: true }, { id: PLAYER }];
    for (const id of [ADMIN, PLAYER]) {
      await db.query(`insert into wni_private.members (room_code, user_id) values ('ABC123', $1::uuid)`, [id]);
      await db.query(`insert into public.wni_room_views (user_id, room_code, revision, view) values ($1, 'ABC123', 1, $2::jsonb)`, [id, JSON.stringify({ code: 'ABC123', revision: 1, myPlayerId: id, players, game: { version: 7 } })]);
    }
    expect((await rpc<{ status: string }>(`select public.wni_admin_set_badge_visibility($1::uuid,$2::uuid,false) as value`, [ADMIN, ADMIN_SESSION])).status).toBe('ok');
    const projections = (await db.query<{ revision: number; view: { revision: number; players: { id: string; isAdmin?: boolean }[]; game: { version: number } } }>('select revision, view from public.wni_room_views')).rows;
    expect(projections).toHaveLength(2);
    for (const row of projections) {
      expect(row.revision).toBe(2);
      expect(row.view.revision).toBe(2);
      expect(row.view.players.find(player => player.id === ADMIN)?.isAdmin).toBeUndefined();
      expect(row.view.game.version).toBe(7);
    }
    const stored = (await db.query<{ record: { players: { id: string; isAdmin?: boolean; showAdminBadge?: boolean }[]; game: unknown } }>('select record from wni_private.rooms')).rows[0].record;
    expect(stored.players.find(player => player.id === ADMIN)).toMatchObject({ isAdmin: true, showAdminBadge: false });
    expect(stored.game).toEqual(record.game);
    expect(await rpc(`select public.wni_admin_access($1::uuid,$2::uuid) as value`, [ADMIN, ADMIN_SESSION])).toEqual({ isAdmin: true, suspended: false, showAdminBadge: false });
    const stale = { ...stored, players: stored.players.map(player => player.id === ADMIN ? { ...player, showAdminBadge: true } : player) };
    await db.query(`update wni_private.rooms set record = $1::jsonb where code = 'ABC123'`, [JSON.stringify(stale)]);
    expect((await db.query<{ record: typeof stored }>('select record from wni_private.rooms')).rows[0].record.players.find(player => player.id === ADMIN)?.showAdminBadge).toBe(false);
    await rpc(`select public.wni_admin_set_badge_visibility($1::uuid,$2::uuid,true) as value`, [ADMIN, ADMIN_SESSION]);
    const restored = (await db.query<{ revision: number; view: { players: { id: string; isAdmin?: boolean }[] } }>('select revision, view from public.wni_room_views')).rows;
    for (const row of restored) {
      expect(row.revision).toBe(3);
      expect(row.view.players.find(player => player.id === ADMIN)?.isAdmin).toBe(true);
    }
  });

  it('sanitizes ordinary stored projections and preserves neutral movement directions', async () => {
    await db.query(`insert into wni_private.rooms (code, revision, record) values ('ABC123', 1, '{}'::jsonb)`);
    const view = {
      code: 'ABC123', myPlayerId: PLAYER,
      players: [{ id: ADMIN, isAdmin: true }],
      game: {
        direction: -1, players: [{ id: ADMIN, name: 'Admin', laps: 0, status: 'active' }, { id: PLAYER, name: 'Warga', laps: 0, status: 'active' }],
        adminAbuse: { enabled: true, effects: { [PLAYER]: { cardsUntilLap: 1, nextDice: { values: [6, 6] } } }, history: [] },
        log: [{ id: 1, turn: 1, text: 'Admin Abuse: mengatur dadu.' }, { id: 2, turn: 1, text: 'Warga menarik Arisan.' }],
        events: [{ id: 1, turn: 1, kind: 'card_drawn', playerId: PLAYER, cardId: 'arisan', blockedByAdmin: true }],
        lastCard: { playerId: PLAYER, cardId: 'arisan' },
      },
    };
    await db.query(`insert into public.wni_room_views (user_id, room_code, revision, view) values ($1, 'ABC123', 1, $2::jsonb)`, [PLAYER, JSON.stringify(view)]);
    const stored = (await db.query<{ view: typeof view & { game: { movementDirections: Record<string, number> } } }>('select view from public.wni_room_views')).rows[0].view;
    expect(stored.game.adminAbuse).toBeUndefined();
    expect(stored.game.movementDirections).toEqual({ [ADMIN]: -1, [PLAYER]: 1 });
    expect(stored.game.events).toEqual([]);
    expect(stored.game.lastCard).toBeNull();
    expect(stored.game.log).toEqual([]);
  });

  it('hides metadata-only secret rows after role or session revocation', async () => {
    await seedAdminProjection({ game: { log: [{ text: 'Admin Abuse: rahasia.' }] } });
    const visible = () => asRole(db, 'authenticated', () => db.query('select view from public.wni_room_views'));
    expect((await visible()).rows).toHaveLength(1);
    await db.query(`update wni_private.account_access set role = 'player' where user_id = '${ADMIN}'`);
    expect((await visible()).rows).toHaveLength(0);
    await db.query(`update wni_private.account_access set role = 'admin' where user_id = '${ADMIN}'`);
    await db.query(`delete from auth.sessions where id = '${ADMIN_SESSION}'`);
    expect((await visible()).rows).toHaveLength(0);
  });

  it.each(['bankrupt', 'membership_removed', 'other_room', 'bot', 'finished', 'room_finished', 'seat_removed', 'game_player_removed'] as const)(
    'denies existing secret rows immediately after %s and sanitizes subsequent writes', async (change) => {
      const secret = { code: 'ABC123', game: { adminAbuse: { enabled: true, history: [{ action: { type: 'rig_dice' } }] }, log: [{ text: 'Admin Abuse: rahasia.' }] } };
      await seedAdminProjection(secret);
      const visible = () => asRole(db, 'authenticated', () => db.query('select view from public.wni_room_views'));
      expect((await visible()).rows).toHaveLength(1);
      if (change === 'membership_removed') {
        await db.query(`delete from wni_private.members where user_id = $1`, [ADMIN]);
      } else if (change === 'other_room') {
        await db.query(`insert into wni_private.rooms (code, revision, record) values ('OTH234', 1, $1::jsonb)`, [JSON.stringify({ ...activeAdminRecord(), code: 'OTH234' })]);
        await db.query(`update public.wni_room_views set view = pg_catalog.jsonb_set(view, '{code}', '"OTH234"'::jsonb) where user_id = $1`, [ADMIN]);
        await db.query(`update wni_private.members set room_code = 'OTH234' where user_id = $1`, [ADMIN]);
      } else {
        const record = activeAdminRecord();
        if (change === 'bankrupt') record.game.players[0].status = 'bankrupt';
        if (change === 'bot') record.players.find(player => player.id === ADMIN)!.isBot = true;
        if (change === 'finished') record.game.status = 'finished';
        if (change === 'room_finished') record.status = 'finished';
        if (change === 'seat_removed') record.players = record.players.filter(player => player.id !== ADMIN);
        if (change === 'game_player_removed') record.game.players = record.game.players.filter(player => player.id !== ADMIN);
        await db.query(`update wni_private.rooms set record = $1::jsonb where code = 'ABC123'`, [JSON.stringify(record)]);
      }
      expect((await visible()).rows).toHaveLength(0);
      await db.query(`update public.wni_room_views set view = $1::jsonb where user_id = $2`, [JSON.stringify(secret), ADMIN]);
      const stored = (await db.query<{ view: typeof secret }>('select view from public.wni_room_views')).rows[0].view;
      expect(stored.game.adminAbuse).toBeUndefined();
      expect(stored.game.log).toEqual([]);
    },
  );

  it('migrates already persisted ordinary secrets while keeping the admin copy and receipts intact', async () => {
    const upgrade = await createAccountDatabase();
    try {
      await upgrade.exec(`create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;`);
      await upgrade.exec(await migration('_admin_panel.sql'));
      await upgrade.exec(`
        insert into auth.users (id) values ('${ADMIN}'), ('${PLAYER}'), ('${OTHER_ADMIN}');
        insert into wni_private.account_access (user_id, role) values ('${ADMIN}', 'admin'), ('${OTHER_ADMIN}', 'admin');
      `);
      await upgrade.query(`insert into wni_private.rooms (code, revision, record) values ('ABC123', 1, $1::jsonb)`, [JSON.stringify(activeAdminRecord())]);
      await upgrade.query(`insert into wni_private.members (room_code, user_id) values ('ABC123', $1::uuid)`, [ADMIN]);
      const view = {
        players: [{ id: ADMIN, isAdmin: true }, { id: PLAYER }],
        game: {
          direction: -1, players: [{ id: PLAYER, name: 'Warga', status: 'active', laps: 0 }],
          adminAbuse: { enabled: true, effects: { [PLAYER]: { cardsUntilLap: 1, nextDice: { values: [6, 6] } } }, history: [] },
          log: [{ id: 1, turn: 1, text: 'Admin Abuse: diaktifkan.' }], events: [], lastCard: null,
        },
      };
      for (const id of [ADMIN, PLAYER, OTHER_ADMIN]) {
        await upgrade.query(`insert into public.wni_room_views (user_id, room_code, revision, view) values ($1, 'ABC123', 1, $2::jsonb)`, [id, JSON.stringify(view)]);
      }
      await upgrade.query(`insert into wni_private.requests (user_id, request_id, fingerprint, response) values ($1, 'legacy-receipt', 'same-hash', $2::jsonb)`, [PLAYER, JSON.stringify({ ok: true, room: view })]);
      await upgrade.exec(await migration('_secret_admin_preferences.sql'));
      const rows = (await upgrade.query<{ user_id: string; view: { game: { adminAbuse?: unknown; log: unknown[]; movementDirections: Record<string, number> } } }>('select user_id, view from public.wni_room_views')).rows;
      const ordinary = rows.find(row => row.user_id === PLAYER)!.view.game;
      expect(ordinary.adminAbuse).toBeUndefined();
      expect(ordinary.log).toEqual([]);
      expect(ordinary.movementDirections).toEqual({ [PLAYER]: 1 });
      expect(rows.find(row => row.user_id === ADMIN)!.view.game.adminAbuse).toBeDefined();
      expect(rows.find(row => row.user_id === OTHER_ADMIN)!.view.game.adminAbuse).toBeUndefined();
      expect((await upgrade.query<{ fingerprint: string; response: { room: typeof view } }>('select fingerprint, response from wni_private.requests')).rows[0])
        .toEqual({ fingerprint: 'same-hash', response: { ok: true, room: view } });
    } finally { await upgrade.close(); }
  }, 30_000);

  it('rechecks admin role inside dashboard and mutations', async () => {
    await db.query(`update wni_private.account_access set role = 'player' where user_id = '${ADMIN}'`);
    const dashboard = await rpc<{ status: string }>(
      `select public.wni_admin_dashboard($1::uuid,$2::uuid,'','',1,1) as value`, [ADMIN, ADMIN_SESSION],
    );
    const mutation = await rpc<{ status: string }>(
      `select public.wni_admin_set_suspended($1::uuid,$2::uuid,$3::uuid,true) as value`, [ADMIN, ADMIN_SESSION, PLAYER],
    );
    expect(dashboard.status).toBe('forbidden');
    expect(mutation.status).toBe('forbidden');
  });

  it('refuses self/admin suspension and audits only successful player suspension', async () => {
    expect((await rpc<{ status: string }>(
      `select public.wni_admin_set_suspended($1::uuid,$2::uuid,$3::uuid,true) as value`, [ADMIN, ADMIN_SESSION, ADMIN],
    )).status).toBe('validation');
    expect((await rpc<{ status: string }>(
      `select public.wni_admin_set_suspended($1::uuid,$2::uuid,$3::uuid,true) as value`, [ADMIN, ADMIN_SESSION, OTHER_ADMIN],
    )).status).toBe('validation');
    expect((await rpc<{ status: string }>(
      `select public.wni_admin_set_suspended($1::uuid,$2::uuid,$3::uuid,true) as value`, [ADMIN, ADMIN_SESSION, PLAYER],
    )).status).toBe('ok');

    const rows = await db.query<{ actor_id: string; action: string; target: string }>(
      'select actor_id, action, target from wni_private.admin_audit_log',
    );
    expect(rows.rows).toEqual([{ actor_id: ADMIN, action: 'set_suspended', target: `${PLAYER}:true` }]);
  });

  it('closes a room with CAS, cleanup, canonical record changes, and an audit row', async () => {
    await db.query(`insert into wni_private.rooms (code, revision, record) values ('ABC123', 1, $1::jsonb)`, [JSON.stringify(roomRecord())]);
    await db.query(`insert into wni_private.members (room_code, user_id) values ('ABC123', '${PLAYER}')`);
    await db.query(`insert into public.wni_room_views (user_id, room_code, revision, view) values ('${PLAYER}', 'ABC123', 1, '{}'::jsonb)`);

    const closed = await rpc<{ status: string; revision: number }>(
      `select public.wni_admin_close_room($1::uuid,$2::uuid,'ABC123',1) as value`, [ADMIN, ADMIN_SESSION],
    );
    expect(closed).toEqual({ status: 'ok', revision: 2 });
    expect((await rpc<{ status: string }>(
      `select public.wni_admin_close_room($1::uuid,$2::uuid,'ABC123',1) as value`, [ADMIN, ADMIN_SESSION],
    )).status).toBe('conflict');

    const room = (await db.query<{ revision: number; record: Record<string, unknown> }>('select revision, record from wni_private.rooms')).rows[0];
    expect(room.revision).toBe(2);
    expect(room.record).toMatchObject({ status: 'abandoned', closedReason: 'admin_closed', hostId: '', players: [], game: null, revision: 2 });
    expect(room.record).not.toHaveProperty('nextBotActionAt');
    expect((await db.query('select * from wni_private.members')).rows).toEqual([]);
    expect((await db.query('select * from public.wni_room_views')).rows).toEqual([]);
    expect((await db.query<{ action: string; target: string }>('select action, target from wni_private.admin_audit_log')).rows)
      .toContainEqual({ action: 'close_room', target: 'ABC123:2' });
  });

  it('returns only deliberate public user and room fields in the dashboard', async () => {
    await db.query(`insert into wni_private.rooms (code, revision, record) values ('ABC123', 1, $1::jsonb)`, [JSON.stringify(roomRecord())]);
    const result = await rpc<{ status: string; dashboard: import('../../packages/admin/src/types.ts').AdminDashboard }>(
      `select public.wni_admin_dashboard($1::uuid,$2::uuid,'','',1,1) as value`, [ADMIN, ADMIN_SESSION],
    );
    expect(result.status).toBe('ok');
    expect(result.dashboard.stats).toMatchObject({ users: 3, activeRooms: 1, playingRooms: 1 });
    expect(result.dashboard.rooms[0]).toMatchObject({ code: 'ABC123', playerCount: 2, humanCount: 1, botCount: 1 });
    const serialized = JSON.stringify(result.dashboard);
    for (const privateKey of ['answer_hash', 'answer_salt', 'password', 'email', 'raw_user_meta_data', 'private']) expect(serialized).not.toContain(privateKey);
  });

  it('revokes projection reads immediately when a player is suspended', async () => {
    await db.query(`insert into wni_private.rooms (code, revision, record) values ('ABC123', 1, $1::jsonb)`, [JSON.stringify(roomRecord())]);
    await db.query(`insert into public.wni_room_views (user_id, room_code, revision, view) values ($1, 'ABC123', 1, '{}'::jsonb)`, [PLAYER]);
    await db.query(`select pg_catalog.set_config('request.jwt.claim.sub', $1, false)`, [PLAYER]);
    await db.query(`select pg_catalog.set_config('request.jwt.claim.session_id', $1, false)`, [PLAYER_SESSION]);
    const visible = () => asRole(db, 'authenticated', () => db.query('select user_id from public.wni_room_views'));
    expect((await visible()).rows).toHaveLength(1);
    await rpc(`select public.wni_admin_set_suspended($1::uuid,$2::uuid,$3::uuid,true) as value`, [ADMIN, ADMIN_SESSION, PLAYER]);
    expect((await visible()).rows).toHaveLength(0);
    await rpc(`select public.wni_admin_set_suspended($1::uuid,$2::uuid,$3::uuid,false) as value`, [ADMIN, ADMIN_SESSION, PLAYER]);
    expect((await visible()).rows).toHaveLength(1);
    await db.query('delete from auth.sessions where id = $1', [PLAYER_SESSION]);
    expect((await visible()).rows).toHaveLength(0);
  });

  it('denies a secret-bearing projection immediately after admin role revocation', async () => {
    await seedAdminProjection({ myPlayerId: ADMIN, game: { adminAbuse: { enabled: true, history: [{ action: { type: 'rig_dice' } }] } } });
    const visible = () => asRole(db, 'authenticated', () => db.query('select view from public.wni_room_views'));
    expect((await visible()).rows).toHaveLength(1);
    await db.query(`update wni_private.account_access set role = 'player' where user_id = '${ADMIN}'`);
    expect((await visible()).rows).toHaveLength(0);
  });

  it('keeps card revisions monotonic and rejects stale edits without exposing audit secrets', async () => {
    const copy = { title: 'Judul', text: 'Isi', tag: 'Tag', icon: 'file', sourceNote: 'Catatan' };
    const saved = await rpc<{ status: string; cardOverride: { revision: number } }>(
      `select public.wni_admin_save_card($1::uuid,$2::uuid,'arisan',$3::jsonb,0) as value`, [ADMIN, ADMIN_SESSION, JSON.stringify(copy)],
    );
    expect(saved.cardOverride.revision).toBe(1);
    expect((await rpc<{ status: string }>(
      `select public.wni_admin_save_card($1::uuid,$2::uuid,'arisan',$3::jsonb,0) as value`, [ADMIN, ADMIN_SESSION, JSON.stringify(copy)],
    )).status).toBe('conflict');
    const reset = await rpc<{ status: string; cardOverride: { copy: null; revision: number } }>(
      `select public.wni_admin_save_card($1::uuid,$2::uuid,'arisan',null,1) as value`, [ADMIN, ADMIN_SESSION],
    );
    expect(reset.cardOverride).toMatchObject({ copy: null, revision: 2 });
    expect(await rpc(`select public.wni_card_copies() as value`)).toEqual({});

    const audit = JSON.stringify((await db.query('select * from wni_private.admin_audit_log')).rows);
    expect(audit).not.toContain('Judul');
    expect(audit).not.toContain('Isi');
  });

  it('allows only verified admins to send/cancel broadcasts while anon/authenticated have read-only access', async () => {
    const denied = await rpc<{ status: string }>(
      `select public.wni_admin_send_broadcast($1::uuid,$2::uuid,'Halo','Pesan','info',15) as value`,
      [PLAYER, PLAYER_SESSION],
    );
    expect(denied.status).toBe('forbidden');

    const sent = await rpc<{ status: string; broadcast: { id: number; title: string; message: string; tone: string; senderName: string; cancelledAt: number | null } }>(
      `select public.wni_admin_send_broadcast($1::uuid,$2::uuid,'Pemeliharaan','Server akan diperbarui pukul 22.00','highlight',30) as value`,
      [ADMIN, ADMIN_SESSION],
    );
    expect(sent.status).toBe('ok');
    expect(sent.broadcast).toMatchObject({
      title: 'Pemeliharaan',
      message: 'Server akan diperbarui pukul 22.00',
      tone: 'highlight',
      senderName: 'Admin_Asli',
      cancelledAt: null,
    });

    const anonRead = await asRole(db, 'anon', () => db.query<{ title: string }>('select title from public.wni_broadcasts'));
    expect(anonRead.rows).toEqual([{ title: 'Pemeliharaan' }]);
    await expect(asRole(db, 'anon', () => db.query(
      `insert into public.wni_broadcasts (title, message, tone, sender_name, expires_at) values ('Spoof','Bad','info','Anon',now() + interval '5 minutes')`,
    ))).rejects.toThrow();
    await expect(asRole(db, 'authenticated', () => db.query(
      `update public.wni_broadcasts set title = 'Edited'`,
    ))).rejects.toThrow();

    const listed = await rpc<{ status: string; broadcasts: Array<{ id: number; title: string }> }>(
      `select public.wni_admin_list_broadcasts($1::uuid,$2::uuid) as value`,
      [ADMIN, ADMIN_SESSION],
    );
    expect(listed.status).toBe('ok');
    expect(listed.broadcasts).toHaveLength(1);

    const cancelled = await rpc<{ status: string; broadcast: { id: number; cancelledAt: number | null } }>(
      `select public.wni_admin_cancel_broadcast($1::uuid,$2::uuid,$3::bigint) as value`,
      [ADMIN, ADMIN_SESSION, sent.broadcast.id],
    );
    expect(cancelled.status).toBe('ok');
    expect(cancelled.broadcast.cancelledAt).toBeTypeOf('number');

    const duplicateCancel = await rpc<{ status: string }>(
      `select public.wni_admin_cancel_broadcast($1::uuid,$2::uuid,$3::bigint) as value`,
      [ADMIN, ADMIN_SESSION, sent.broadcast.id],
    );
    expect(duplicateCancel.status).toBe('conflict');

    const audit = await db.query<{ actor_id: string; action: string; target: string }>(
      'select actor_id, action, target from wni_private.admin_audit_log order by id',
    );
    expect(audit.rows).toEqual([
      { actor_id: ADMIN, action: 'send_broadcast', target: `broadcast:${sent.broadcast.id}` },
      { actor_id: ADMIN, action: 'cancel_broadcast', target: `broadcast:${sent.broadcast.id}` },
    ]);
  });
});
