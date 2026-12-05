import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { asRole } from '../accounts/helpers/database.ts';
import {
  A, A_SESSION, B, B_SESSION, C, C_SESSION, D, D_SESSION,
  createSocialDatabase, resetSocialDatabase, seedRoom, social,
} from './helpers/database.ts';

let db: PGlite;

async function becomeFriends(): Promise<void> {
  expect(await social(db, A, A_SESSION, 'friend-a-b-1', 'friend_request', { username: 'BIMA' })).toMatchObject({ ok: true });
  expect(await social(db, B, B_SESSION, 'friend-b-a-1', 'friend_respond', { friendId: A, accept: true })).toMatchObject({ ok: true });
}

describe('social database security and behavior', () => {
  beforeAll(async () => { db = await createSocialDatabase(); }, 30_000);
  beforeEach(async () => { await resetSocialDatabase(db); });
  afterAll(async () => { await db?.close(); });

  it('exposes only the service-role RPC and requires an active, unsuspended managed session', async () => {
    await expect(asRole(db, 'anon', () => db.query(
      `select public.wni_social_execute('${A}','${A_SESSION}','x','state','{}')`,
    ))).rejects.toThrow(/permission denied/i);
    await expect(asRole(db, 'authenticated', () => db.query('select * from wni_private.social_friendships')))
      .rejects.toThrow(/permission denied/i);
    await expect(asRole(db, 'authenticated', () => db.query(
      `select public.wni_social_execute('${A}','${A_SESSION}','x','state','{}')`,
    ))).rejects.toThrow(/permission denied/i);

    const rpcSecurity = (await db.query<{ prosecdef: boolean; proconfig: string[] }>(`
      select procedures.prosecdef, procedures.proconfig
      from pg_catalog.pg_proc as procedures
      inner join pg_catalog.pg_namespace as schemas on schemas.oid = procedures.pronamespace
      where schemas.nspname = 'public' and procedures.proname = 'wni_social_execute'
    `)).rows[0];
    expect(rpcSecurity).toEqual({ prosecdef: false, proconfig: ['search_path=""'] });
    const privateTables = await db.query<{ relrowsecurity: boolean; relforcerowsecurity: boolean }>(`
      select tables.relrowsecurity, tables.relforcerowsecurity
      from pg_catalog.pg_class as tables
      inner join pg_catalog.pg_namespace as schemas on schemas.oid = tables.relnamespace
      where schemas.nspname = 'wni_private' and tables.relname like 'social_%'
        and tables.relkind = 'r'
    `);
    expect(privateTables.rows).toHaveLength(6);
    expect(privateTables.rows.every((row) => row.relrowsecurity && row.relforcerowsecurity)).toBe(true);

    expect(await social(db, A, B_SESSION, 'bad-session', 'state')).toMatchObject({ ok: false, code: 'INVALID_SESSION' });
    await db.query(`insert into wni_private.account_access (user_id, suspended) values ($1, true)`, [A]);
    expect(await social(db, A, A_SESSION, 'suspended', 'state')).toMatchObject({ ok: false, code: 'INVALID_SESSION' });
  });

  it('supports case-insensitive requests, explicit accept/decline, safe duplicates, and removal', async () => {
    const requested = await social(db, A, A_SESSION, 'request-1', 'friend_request', { username: ' BiMa ' });
    expect(requested).toMatchObject({ ok: true, state: { outgoing: [{ id: B, username: 'BiMa' }] } });
    const duplicate = await social(db, A, A_SESSION, 'request-1', 'friend_request', { username: ' BiMa ' });
    expect(duplicate).toEqual(requested);
    expect((await db.query<{ count: number }>('select count(*)::integer as count from wni_private.social_friendships')).rows[0].count).toBe(1);
    expect(await social(db, A, A_SESSION, 'request-1', 'friend_remove', { friendId: B }))
      .toMatchObject({ ok: false, code: 'VALIDATION' });

    const crossed = await social(db, B, B_SESSION, 'cross-1', 'friend_request', { username: 'AYU' });
    expect(crossed).toMatchObject({ ok: true, state: { incoming: [{ id: A }] } });
    expect(await social(db, B, B_SESSION, 'decline-1', 'friend_respond', { friendId: A, accept: false }))
      .toMatchObject({ ok: true, state: { incoming: [] } });

    await social(db, A, A_SESSION, 'request-2', 'friend_request', { username: 'bima' });
    const accepted = await social(db, B, B_SESSION, 'accept-1', 'friend_respond', { friendId: A, accept: true });
    expect(accepted).toMatchObject({ ok: true, state: { friends: [{ id: A, username: 'AyU' }] } });
    expect(await social(db, A, A_SESSION, 'remove-1', 'friend_remove', { friendId: B }))
      .toMatchObject({ ok: true, state: { friends: [] } });
  });

  it('creates ten-minute invites only for accepted friends from a live, open lobby', async () => {
    await becomeFriends();
    await seedRoom(db, [{ id: A, name: 'AyU' }]);
    const sent = await social(db, A, A_SESSION, 'invite-1', 'room_invite', { friendId: B, roomCode: 'abc123' });
    expect(sent).toMatchObject({ ok: true });
    const incoming = await social(db, B, B_SESSION, 'state-b-1', 'state');
    expect(incoming.state?.invites[0]).toMatchObject({ roomCode: 'ABC123', from: { id: A, username: 'AyU' } });
    expect(incoming.state!.invites[0].expiresAt - Date.now()).toBeGreaterThan(9 * 60 * 1000);

    await db.query(`update wni_private.rooms set record = jsonb_set(record, '{status}', '"playing"') where code = 'ABC123'`);
    expect(await social(db, B, B_SESSION, 'state-started', 'state'))
      .toMatchObject({ ok: true, state: { invites: [] } });
    await db.query(`update wni_private.rooms set record = jsonb_set(record, '{status}', '"lobby"') where code = 'ABC123'`);

    const inviteId = incoming.state!.invites[0].id;
    expect(await social(db, B, B_SESSION, 'dismiss-1', 'invite_dismiss', { inviteId }))
      .toMatchObject({ ok: true, state: { invites: [] } });

    await db.exec(`delete from wni_private.rooms`);
    await seedRoom(db, [{ id: A, name: 'AyU' }], 'lobby', Date.now() - 100_000);
    expect(await social(db, A, A_SESSION, 'invite-stale', 'room_invite', { friendId: B, roomCode: 'ABC123' }))
      .toMatchObject({ ok: false, code: 'VALIDATION' });

    await db.exec(`delete from wni_private.rooms`);
    await seedRoom(db, [
      { id: A, name: 'AyU' },
      { id: C, name: 'CiTrA' },
      { id: crypto.randomUUID(), name: 'Bot 1', isBot: true },
      { id: crypto.randomUUID(), name: 'Bot 2', isBot: true },
      { id: crypto.randomUUID(), name: 'Bot 3', isBot: true },
    ]);
    expect(await social(db, A, A_SESSION, 'invite-full', 'room_invite', { friendId: B, roomCode: 'ABC123' }))
      .toMatchObject({ ok: false, code: 'VALIDATION' });
    expect(await social(db, D, D_SESSION, 'invite-outsider', 'room_invite', { friendId: A, roomCode: 'ABC123' }))
      .toMatchObject({ ok: false, code: 'VALIDATION' });
  });

  it('keeps chat inside current human membership, rate limits writes, dedupes, and returns the latest 50 chronologically', async () => {
    await becomeFriends();
    await seedRoom(db, [{ id: A, name: 'AyU' }, { id: B, name: 'BiMa' }]);
    const first = await social(db, A, A_SESSION, 'chat-1', 'chat_send', { roomCode: 'ABC123', body: ' Halo room ' });
    expect(first).toMatchObject({ ok: true, state: { messages: [{ sender: { id: A, username: 'AyU' }, body: 'Halo room' }] } });
    expect(await social(db, A, A_SESSION, 'chat-1', 'chat_send', { roomCode: 'ABC123', body: ' Halo room ' })).toEqual(first);
    expect((await db.query<{ count: number }>('select count(*)::integer as count from wni_private.social_chat_messages')).rows[0].count).toBe(1);
    expect(await social(db, A, A_SESSION, 'chat-fast', 'chat_send', { roomCode: 'ABC123', body: 'terlalu cepat' }))
      .toMatchObject({ ok: false, code: 'RATE_LIMITED' });
    expect(await social(db, C, C_SESSION, 'chat-outsider', 'state', { roomCode: 'ABC123' }))
      .toMatchObject({ ok: true, state: { messages: [] } });
    expect(await social(db, B, B_SESSION, 'chat-long', 'chat_send', { roomCode: 'ABC123', body: 'x'.repeat(501) }))
      .toMatchObject({ ok: false, code: 'VALIDATION' });

    for (let index = 1; index <= 52; index += 1) {
      await db.query(`update wni_private.social_chat_rate_limits set last_sent_at = pg_catalog.clock_timestamp() - interval '2 seconds' where user_id = $1`, [A]);
      expect(await social(db, A, A_SESSION, `bulk-${index}`, 'chat_send', { roomCode: 'ABC123', body: `pesan-${index}` }))
        .toMatchObject({ ok: true });
    }
    const state = await social(db, B, B_SESSION, 'chat-state-b', 'state', { roomCode: 'ABC123' });
    expect(state.state?.messages).toHaveLength(50);
    expect(state.state?.messages[0].body).toBe('pesan-3');
    expect(state.state?.messages.at(-1)?.body).toBe('pesan-52');

    await db.query(`insert into wni_private.social_chat_messages (room_code, sender_id, body, created_at)
      select 'ABC123', $1::uuid, 'arsip-' || series::text,
        pg_catalog.clock_timestamp() - (series * interval '1 second')
      from pg_catalog.generate_series(1, 170) as series`, [B]);
    await db.query(`update wni_private.social_chat_rate_limits set last_sent_at = pg_catalog.clock_timestamp() - interval '2 seconds' where user_id = $1`, [A]);
    expect(await social(db, A, A_SESSION, 'retention-trigger', 'chat_send', { roomCode: 'ABC123', body: 'pesan terbaru' }))
      .toMatchObject({ ok: true });
    expect((await db.query<{ count: number }>(`select count(*)::integer as count from wni_private.social_chat_messages where room_code = 'ABC123'`)).rows[0].count).toBe(200);

    await db.query(`update wni_private.rooms set record = jsonb_set(record, '{status}', '"abandoned"') where code = 'ABC123'`);
    expect(await social(db, A, A_SESSION, 'chat-closed', 'chat_send', { roomCode: 'ABC123', body: 'tidak boleh' }))
      .toMatchObject({ ok: false, code: 'VALIDATION' });
    expect(await social(db, A, A_SESSION, 'state-closed', 'state', { roomCode: 'ABC123' }))
      .toMatchObject({ ok: true, state: { friends: [{ id: B }], messages: [] } });
    await db.query(`delete from wni_private.members where room_code = 'ABC123' and user_id = $1`, [A]);
    const safeDuplicate = await social(db, A, A_SESSION, 'chat-1', 'chat_send', { roomCode: 'ABC123', body: ' Halo room ' });
    expect(safeDuplicate).toMatchObject({ ok: true, state: { friends: [{ id: B }], messages: [] } });
    expect((await db.query<{ count: number }>(`select count(*)::integer as count from wni_private.social_chat_messages where room_code = 'ABC123'`)).rows[0].count).toBe(200);
    expect((await db.query<{ response: Record<string, unknown> }>(`
      select response from wni_private.social_requests where actor_id = $1 and request_id = 'chat-1'
    `, [A])).rows[0].response).toEqual({ ok: true });
  });

  it('does not expose chat when a stale members row outlives the canonical room seat', async () => {
    await seedRoom(db, [{ id: A, name: 'AyU' }, { id: B, name: 'BiMa' }]);
    const original = await social(db, A, A_SESSION, 'stale-seat-chat', 'chat_send', {
      roomCode: 'ABC123', body: 'pesan sebelum keluar',
    });
    expect(original).toMatchObject({ ok: true, state: { messages: [{ body: 'pesan sebelum keluar' }] } });

    // Reproduce a partially committed seat removal: canonical room JSON no
    // longer contains A, while the derived members row is accidentally stale.
    await db.query(`
      update wni_private.rooms as rooms
      set record = pg_catalog.jsonb_set(rooms.record, '{players}', (
        select pg_catalog.jsonb_agg(seats.player order by seats.ordinal)
        from pg_catalog.jsonb_array_elements(rooms.record -> 'players')
          with ordinality as seats(player, ordinal)
        where seats.player ->> 'id' <> $1
      ))
      where rooms.code = 'ABC123'
    `, [A]);
    expect((await db.query<{ count: number }>(`
      select count(*)::integer as count from wni_private.members
      where room_code = 'ABC123' and user_id = $1
    `, [A])).rows[0].count).toBe(1);

    expect(await social(db, A, A_SESSION, 'stale-seat-state', 'state', { roomCode: 'ABC123' }))
      .toMatchObject({ ok: true, state: { messages: [] } });
    expect(await social(db, A, A_SESSION, 'stale-seat-chat', 'chat_send', {
      roomCode: 'ABC123', body: 'pesan sebelum keluar',
    })).toMatchObject({ ok: true, state: { messages: [] } });
    expect(await social(db, A, A_SESSION, 'stale-seat-new', 'chat_send', {
      roomCode: 'ABC123', body: 'harus ditolak',
    })).toMatchObject({ ok: false, code: 'VALIDATION' });
    expect((await db.query<{ count: number }>(`
      select count(*)::integer as count from wni_private.social_chat_messages
      where room_code = 'ABC123'
    `)).rows[0].count).toBe(1);
  });

  it('hides expired invitations and refuses to replace a friend already seated elsewhere', async () => {
    await becomeFriends();
    await seedRoom(db, [{ id: A, name: 'AyU' }]);
    await social(db, A, A_SESSION, 'invite-expire', 'room_invite', { friendId: B, roomCode: 'ABC123' });
    await db.exec(`update wni_private.social_room_invites
      set created_at = pg_catalog.clock_timestamp() - interval '2 minutes',
          expires_at = pg_catalog.clock_timestamp() - interval '1 minute'`);
    expect(await social(db, B, B_SESSION, 'expired-state', 'state')).toMatchObject({ ok: true, state: { invites: [] } });

    expect(await social(db, A, A_SESSION, 'remove-with-invite', 'friend_remove', { friendId: B }))
      .toMatchObject({ ok: true });
    expect((await db.query<{ count: number }>('select count(*)::integer as count from wni_private.social_room_invites')).rows[0].count).toBe(0);

    await db.query(`insert into wni_private.members (room_code, user_id) values ('ABC123', $1::uuid)`, [B]);
    expect(await social(db, A, A_SESSION, 'invite-seated', 'room_invite', { friendId: B, roomCode: 'ABC123' }))
      .toMatchObject({ ok: false, code: 'VALIDATION' });
  });

  it('limits non-chat social mutations to twenty new requests per minute', async () => {
    for (let index = 1; index <= 20; index += 1) {
      expect(await social(db, A, A_SESSION, `flood-${index}`, 'friend_request', { username: 'bima' }))
        .toMatchObject({ ok: true });
    }
    expect(await social(db, A, A_SESSION, 'flood-21', 'friend_request', { username: 'bima' }))
      .toMatchObject({ ok: false, code: 'RATE_LIMITED' });
    expect((await db.query<{ count: number }>('select count(*)::integer as count from wni_private.social_friendships')).rows[0].count).toBe(1);
  });
});

