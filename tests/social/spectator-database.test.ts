import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createGame } from '../../packages/game/src/index.ts';
import { asRole } from '../accounts/helpers/database.ts';
import {
  A, A_SESSION, B, B_SESSION, C,
  createSocialDatabase, resetSocialDatabase, seedRoom, social, spectate,
} from './helpers/database.ts';

let db: PGlite;

async function acceptFriendship(): Promise<void> {
  await social(db, A, A_SESSION, 'request-a-b', 'friend_request', { username: 'bima' });
  await social(db, B, B_SESSION, 'accept-a-b', 'friend_respond', { friendId: A, accept: true });
}

async function seedPlayingRoom(matchId = 'match-one', status: 'playing' | 'finished' = 'playing') {
  await seedRoom(db, [{ id: B, name: 'BiMa' }, { id: C, name: 'CiTrA' }], status);
  const game = createGame([
    { id: B, name: 'BiMa', character: 0 },
    { id: C, name: 'CiTrA', character: 1 },
  ], () => 0);
  game.matchId = matchId;
  game.status = status;
  await db.query(`update wni_private.rooms set record = pg_catalog.jsonb_set(record, '{game}', $1::jsonb) where code = 'ABC123'`, [JSON.stringify(game)]);
  return game;
}

describe('friend spectator database boundary', () => {
  beforeAll(async () => { db = await createSocialDatabase(); }, 30_000);
  beforeEach(async () => { await resetSocialDatabase(db); });
  afterAll(async () => { await db?.close(); });

  it('exposes the read RPC only to service_role and revalidates the managed session', async () => {
    await expect(asRole(db, 'anon', () => db.query(
      `select public.wni_spectate_friend('${A}','${A_SESSION}','${B}',null)`,
    ))).rejects.toThrow(/permission denied/i);
    await expect(asRole(db, 'authenticated', () => db.query(
      `select public.wni_spectate_friend('${A}','${A_SESSION}','${B}',null)`,
    ))).rejects.toThrow(/permission denied/i);

    const security = (await db.query<{ prosecdef: boolean; provolatile: string; proconfig: string[] }>(`
      select procedures.prosecdef, procedures.provolatile, procedures.proconfig
      from pg_catalog.pg_proc as procedures
      inner join pg_catalog.pg_namespace as schemas on schemas.oid = procedures.pronamespace
      where schemas.nspname = 'public' and procedures.proname = 'wni_spectate_friend'
    `)).rows[0];
    expect(security).toEqual({ prosecdef: false, provolatile: 's', proconfig: ['search_path=""'] });
    expect(await spectate(db, A, B_SESSION, B)).toMatchObject({ ok: false, code: 'INVALID_SESSION' });
    await db.query(`insert into wni_private.account_access (user_id, suspended) values ($1, true)`, [A]);
    expect(await spectate(db, A, A_SESSION, B)).toMatchObject({ ok: false, code: 'INVALID_SESSION' });
  });

  it('reveals a room only to accepted friends while leaving no seat, heartbeat, receipt, or game mutation', async () => {
    const game = await seedPlayingRoom();
    expect(await spectate(db, A, A_SESSION, B)).toEqual({ ok: true, record: null });

    await social(db, A, A_SESSION, 'pending-a-b', 'friend_request', { username: 'bima' });
    expect(await spectate(db, A, A_SESSION, B)).toEqual({ ok: true, record: null });
    await social(db, B, B_SESSION, 'accept-a-b', 'friend_respond', { friendId: A, accept: true });

    const before = (await db.query<{ record: unknown; revision: number }>(`
      select record, revision from wni_private.rooms where code = 'ABC123'
    `)).rows[0];
    const watched = await spectate(db, A, A_SESSION, B);
    expect(watched).toMatchObject({
      ok: true,
      friend: { id: B, username: 'BiMa' },
      record: { code: 'ABC123', revision: 1, game: { matchId: 'match-one', version: game.version } },
    });
    expect((await db.query<{ count: number }>(`
      select count(*)::integer as count from wni_private.members where user_id = $1
    `, [A])).rows[0].count).toBe(0);
    expect((await db.query<{ count: number }>(`
      select count(*)::integer as count from public.wni_room_views where user_id = $1
    `, [A])).rows[0].count).toBe(0);
    expect((await db.query<{ count: number }>(`
      select count(*)::integer as count from wni_private.social_requests where actor_id = $1
    `, [A])).rows[0].count).toBe(1);
    expect((await db.query<{ record: unknown; revision: number }>(`
      select record, revision from wni_private.rooms where code = 'ABC123'
    `)).rows[0]).toEqual(before);
  });

  it('requires a current human target seat, an unexpired room, and a live human host lease', async () => {
    await acceptFriendship();
    await seedPlayingRoom();
    expect(await spectate(db, A, A_SESSION, B)).toMatchObject({ ok: true, record: { status: 'playing' } });
    expect(await social(db, A, A_SESSION, 'playing-state', 'state'))
      .toMatchObject({ state: { friends: [{ id: B, playing: true }] } });

    await db.query(`delete from wni_private.members where user_id = $1`, [B]);
    expect(await spectate(db, A, A_SESSION, B)).toEqual({ ok: true, record: null });
    await db.query(`insert into wni_private.members (room_code, user_id) values ('ABC123', $1)`, [B]);

    await db.exec(`update wni_private.rooms set expires_at = pg_catalog.clock_timestamp() - interval '1 second'`);
    expect(await spectate(db, A, A_SESSION, B)).toEqual({ ok: true, record: null });
    await db.exec(`update wni_private.rooms set expires_at = pg_catalog.clock_timestamp() + interval '1 hour'`);

    await db.query(`update wni_private.rooms set record = pg_catalog.jsonb_set(
      record, '{players,0,lastSeenAt}', pg_catalog.to_jsonb($1::bigint)
    )`, [Date.now() - 90_001]);
    expect(await spectate(db, A, A_SESSION, B)).toEqual({ ok: true, record: null });
    const state = await social(db, A, A_SESSION, 'not-playing-state', 'state');
    expect(state.state?.friends).toEqual([{ id: B, username: 'BiMa' }]);
  });

  it('allows a pinned final board but rejects a new watch and stale pins after a rematch', async () => {
    await acceptFriendship();
    await seedPlayingRoom('match-one');
    expect(await spectate(db, A, A_SESSION, B, 'match-one')).toMatchObject({ ok: true, record: { status: 'playing' } });

    await db.exec(`update wni_private.rooms set record = pg_catalog.jsonb_set(
      pg_catalog.jsonb_set(record, '{status}', '"finished"'::jsonb),
      '{game,status}', '"finished"'::jsonb
    )`);
    expect(await spectate(db, A, A_SESSION, B)).toEqual({ ok: true, record: null });
    expect(await spectate(db, A, A_SESSION, B, 'match-one')).toMatchObject({
      ok: true, record: { status: 'finished', game: { status: 'finished', matchId: 'match-one' } },
    });

    await db.exec(`update wni_private.rooms set record = pg_catalog.jsonb_set(
      pg_catalog.jsonb_set(
        pg_catalog.jsonb_set(record, '{status}', '"playing"'::jsonb),
        '{game,status}', '"playing"'::jsonb
      ),
      '{game,matchId}', '"match-two"'::jsonb
    )`);
    expect(await spectate(db, A, A_SESSION, B, 'match-one')).toEqual({ ok: true, record: null });
    expect(await spectate(db, A, A_SESSION, B)).toMatchObject({
      ok: true, record: { game: { matchId: 'match-two' } },
    });
  });
});
