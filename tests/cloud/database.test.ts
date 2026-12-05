import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const ACTOR = '10000000-0000-4000-8000-000000000001';
const PLAYER_B = '20000000-0000-4000-8000-000000000002';
const PLAYER_C = '30000000-0000-4000-8000-000000000003';
const PLAYER_D = '40000000-0000-4000-8000-000000000004';

interface CommitResult {
  status: 'committed' | 'duplicate' | 'conflict' | 'seat_conflict' | 'request_mismatch';
  response?: unknown;
  fingerprint?: string;
}

let db: PGlite;

const player = (id: string, name: string, character = 0, isBot = false) => ({
  id,
  name,
  character,
  ready: isBot,
  lastSeenAt: Date.now(),
  ...(isBot ? { isBot: true } : {}),
});

function record(
  code: string,
  revision: number,
  players: ReturnType<typeof player>[],
  status: 'lobby' | 'playing' | 'finished' | 'abandoned' = 'lobby',
) {
  return {
    code,
    hostId: players[0]?.id ?? ACTOR,
    status,
    players,
    game: null,
    revision,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

function projections(code: string, revision: number, players: ReturnType<typeof player>[]) {
  return players.filter((entry) => !entry.isBot).map(({ id, name, character, ready }) => ({
    user_id: id,
    room_code: code,
    revision,
    view: {
      code,
      hostId: players[0]?.id ?? ACTOR,
      status: 'lobby',
      players: players.map((entry) => ({
        id: entry.id,
        name: entry.name,
        character: entry.character,
        ready: entry.ready,
        connected: true,
      })),
      myPlayerId: id,
      game: null,
      revision,
    },
  }));
}

async function asRole<T>(
  role: 'anon' | 'authenticated' | 'service_role',
  userId: string | null,
  work: () => Promise<T>,
): Promise<T> {
  await db.exec('set role ' + role);
  await db.query(
    `select pg_catalog.set_config('request.jwt.claim.sub', $1, false)`,
    [userId ?? ''],
  );
  try {
    return await work();
  } finally {
    await db.exec('reset role');
    await db.query(`select pg_catalog.set_config('request.jwt.claim.sub', '', false)`);
  }
}

async function commit(input: {
  actor: string;
  requestId: string;
  fingerprint?: string;
  expectedRevision: number;
  record: ReturnType<typeof record>;
  views?: ReturnType<typeof projections>;
  response?: unknown;
}): Promise<CommitResult> {
  return asRole('service_role', null, async () => {
    const result = await db.query<{ result: CommitResult }>(
      `select public.wni_commit_room(
        $1::uuid,
        $2::text,
        $3::text,
        $4::bigint,
        $5::jsonb,
        $6::jsonb,
        $7::jsonb
      ) as result`,
      [
        input.actor,
        input.requestId,
        input.fingerprint ?? 'fp-' + input.requestId,
        input.expectedRevision,
        JSON.stringify(input.record),
        JSON.stringify(input.views ?? projections(
          input.record.code,
          input.record.revision,
          input.record.players,
        )),
        JSON.stringify(input.response ?? { ok: true }),
      ],
    );
    return result.rows[0].result;
  });
}

async function createRoom(
  code = 'ABC123',
  actor = ACTOR,
  requestId = 'create-1',
) {
  const players = [player(actor, actor === ACTOR ? 'Ayu' : 'Bima')];
  return commit({
    actor,
    requestId,
    expectedRevision: 0,
    record: record(code, 1, players),
  });
}

describe('Supabase multiplayer database contract', () => {
  beforeAll(async () => {
    db = new PGlite();
    const bootstrap = await readFile(
      resolve('tests/cloud/fixtures/supabase-bootstrap.sql'),
      'utf8',
    );
    const migration = await readFile(
      resolve('supabase/migrations/20261018055212_wni_multiplayer.sql'),
      'utf8',
    );
    await db.exec(bootstrap);
    await db.exec(migration);
    for (const name of (await readdir(resolve('supabase/migrations')))
      .filter((name) => name.endsWith('_computer_players.sql') || name.endsWith('_host_continuation.sql')).sort()) {
      await db.exec(await readFile(resolve('supabase/migrations', name), 'utf8'));
    }
  }, 30_000);

  beforeEach(async () => {
    await db.exec(`
      truncate table
        public.wni_room_views,
        wni_private.members,
        wni_private.rooms,
        wni_private.requests,
        wni_private.rate_limits
      cascade
    `);
  });

  afterAll(async () => {
    await db?.close();
  });

  it('isolates each authenticated projection and denies browser writes/private access', async () => {
    expect((await createRoom()).status).toBe('committed');

    const joinedPlayers = [player(ACTOR, 'Ayu'), player(PLAYER_B, 'Bima', 1)];
    expect((await commit({
      actor: PLAYER_B,
      requestId: 'join-b',
      expectedRevision: 1,
      record: record('ABC123', 2, joinedPlayers),
    })).status).toBe('committed');

    const ownRows = await asRole('authenticated', ACTOR, () =>
      db.query<{ user_id: string; view: { myPlayerId: string } }>(
        'select user_id, view from public.wni_room_views order by user_id',
      ),
    );
    expect(ownRows.rows).toHaveLength(1);
    expect(ownRows.rows[0].user_id).toBe(ACTOR);
    expect(ownRows.rows[0].view.myPlayerId).toBe(ACTOR);

    await expect(asRole('authenticated', ACTOR, () =>
      db.query(`insert into public.wni_room_views(user_id, room_code, revision, view)
        values ($1, 'ABC123', 9, '{}'::jsonb)`, [PLAYER_C]),
    )).rejects.toThrow(/permission denied/i);

    await expect(asRole('authenticated', ACTOR, () =>
      db.query('select * from wni_private.rooms'),
    )).rejects.toThrow(/permission denied/i);

    await expect(asRole('authenticated', ACTOR, () =>
      db.query(`select public.wni_load_room('ABC123')`),
    )).rejects.toThrow(/permission denied/i);

    await expect(asRole('anon', null, () =>
      db.query('select * from public.wni_room_views'),
    )).rejects.toThrow(/permission denied/i);
  });

  it('enforces CAS while returning idempotent retries before stale checks', async () => {
    expect((await createRoom()).status).toBe('committed');

    const duplicate = await commit({
      actor: ACTOR,
      requestId: 'create-1',
      expectedRevision: 99,
      record: record('ABC123', 100, [player(ACTOR, 'Ayu')]),
    });
    expect(duplicate).toEqual({
      status: 'duplicate',
      response: { ok: true },
      fingerprint: 'fp-create-1',
    });

    const mismatch = await commit({
      actor: ACTOR,
      requestId: 'create-1',
      fingerprint: 'a-different-command',
      expectedRevision: 1,
      record: record('ABC123', 2, [player(ACTOR, 'Ayu')]),
    });
    expect(mismatch.status).toBe('request_mismatch');

    const current = await commit({
      actor: ACTOR,
      requestId: 'advance',
      expectedRevision: 1,
      record: record('ABC123', 2, [player(ACTOR, 'Ayu')]),
    });
    expect(current.status).toBe('committed');

    const stale = await commit({
      actor: ACTOR,
      requestId: 'stale',
      expectedRevision: 1,
      record: record('ABC123', 2, [player(ACTOR, 'Ayu')]),
    });
    expect(stale.status).toBe('conflict');

    await asRole('service_role', null, () =>
      db.query(`update wni_private.requests
        set created_at = pg_catalog.clock_timestamp() - interval '25 hours'
        where user_id = $1 and request_id = 'create-1'`, [ACTOR]),
    );
    const reusedAfterRetention = await commit({
      actor: ACTOR,
      requestId: 'create-1',
      fingerprint: 'new-command-after-retention',
      expectedRevision: 2,
      record: record('ABC123', 3, [player(ACTOR, 'Ayu')]),
    });
    expect(reusedAfterRetention.status).toBe('committed');
  });

  it('defends capacity and one-active-seat constraints', async () => {
    expect((await createRoom()).status).toBe('committed');

    const secondRoom = await createRoom('XYZ789', ACTOR, 'other-room');
    expect(secondRoom.status).toBe('seat_conflict');

    const sixPlayers = [
      player(ACTOR, 'Ayu'),
      player(PLAYER_B, 'Bima', 1),
      player(PLAYER_C, 'Citra', 2),
      player('40000000-0000-4000-8000-000000000004', 'Dewi', 3),
      player('50000000-0000-4000-8000-000000000005', 'Eko', 4),
      player('60000000-0000-4000-8000-000000000006', 'Fani'),
    ];
    const overCapacity = await commit({
      actor: ACTOR,
      requestId: 'over-capacity',
      expectedRevision: 1,
      record: record('ABC123', 2, sixPlayers),
    });
    expect(overCapacity.status).toBe('conflict');

    const count = await asRole('service_role', null, () =>
      db.query<{ count: number }>('select count(*)::int as count from wni_private.rooms'),
    );
    expect(count.rows[0].count).toBe(1);
  });

  it('replaces projections atomically and releases every seat on abandonment', async () => {
    expect((await createRoom()).status).toBe('committed');
    const joinedPlayers = [player(ACTOR, 'Ayu'), player(PLAYER_B, 'Bima', 1)];
    expect((await commit({
      actor: PLAYER_B,
      requestId: 'join-b',
      expectedRevision: 1,
      record: record('ABC123', 2, joinedPlayers),
    })).status).toBe('committed');

    expect((await commit({
      actor: ACTOR,
      requestId: 'remove-b',
      expectedRevision: 2,
      record: record('ABC123', 3, [player(ACTOR, 'Ayu')]),
    })).status).toBe('committed');

    const removed = await asRole('service_role', null, () =>
      db.query<{ membership: number; projection: number }>(`
        select
          (select count(*)::int from wni_private.members where user_id = $1) as membership,
          (select count(*)::int from public.wni_room_views where user_id = $1) as projection
      `, [PLAYER_B]),
    );
    expect(removed.rows[0]).toEqual({ membership: 0, projection: 0 });

    expect((await commit({
      actor: ACTOR,
      requestId: 'abandon',
      expectedRevision: 3,
      record: record('ABC123', 4, [], 'abandoned'),
      views: [],
    })).status).toBe('committed');

    const seats = await asRole('service_role', null, () =>
      db.query<{ members: number; views: number }>(`
        select
          (select count(*)::int from wni_private.members) as members,
          (select count(*)::int from public.wni_room_views) as views
      `),
    );
    expect(seats.rows[0]).toEqual({ members: 0, views: 0 });
  });

  it('expires rooms using the database clock and releases dependent seats', async () => {
    expect((await createRoom()).status).toBe('committed');
    await asRole('service_role', null, () =>
      db.query(`update wni_private.rooms
        set expires_at = pg_catalog.clock_timestamp() - interval '1 second'
        where code = 'ABC123'`),
    );

    const found = await asRole('service_role', null, () =>
      db.query<{ code: string | null }>(
        'select public.wni_find_room($1::uuid) as code',
        [ACTOR],
      ),
    );
    expect(found.rows[0].code).toBeNull();

    const remaining = await asRole('service_role', null, () =>
      db.query<{ rooms: number; members: number; views: number }>(`
        select
          (select count(*)::int from wni_private.rooms) as rooms,
          (select count(*)::int from wni_private.members) as members,
          (select count(*)::int from public.wni_room_views) as views
      `),
    );
    expect(remaining.rows[0]).toEqual({ rooms: 0, members: 0, views: 0 });
  });

  it('limits each account to 80 commands per 10-second window', async () => {
    for (let index = 0; index < 80; index += 1) {
      const allowed = await asRole('service_role', null, () =>
        db.query<{ allowed: boolean }>(
          'select public.wni_rate_limit($1::uuid) as allowed',
          [ACTOR],
        ),
      );
      expect(allowed.rows[0].allowed).toBe(true);
    }

    const denied = await asRole('service_role', null, () =>
      db.query<{ allowed: boolean }>(
        'select public.wni_rate_limit($1::uuid) as allowed',
        [ACTOR],
      ),
    );
    expect(denied.rows[0].allowed).toBe(false);
  });

  it('excludes computer seats from membership and refuses bot projections or a computer host', async () => {
    const bot = player(PLAYER_C, 'Komputer', 2, true);
    const roster = [player(ACTOR, 'Ayu'), bot];
    expect((await commit({ actor: ACTOR, requestId: 'create-bot', expectedRevision: 0, record: record('ABC123', 1, roster) })).status).toBe('committed');
    expect((await db.query('select user_id from wni_private.members')).rows).toEqual([{ user_id: ACTOR }]);
    expect((await db.query('select user_id from public.wni_room_views')).rows).toEqual([{ user_id: ACTOR }]);
    const views = projections('ABC123', 2, roster);
    views.push({ ...views[0], user_id: bot.id, view: { ...views[0].view, myPlayerId: bot.id } });
    expect((await commit({ actor: ACTOR, requestId: 'project-bot', expectedRevision: 1, record: record('ABC123', 2, roster), views })).status).toBe('conflict');
    expect((await commit({ actor: ACTOR, requestId: 'bot-host', expectedRevision: 1, record: { ...record('ABC123', 2, roster), hostId: bot.id } })).status).toBe('conflict');
    await expect(asRole('authenticated', ACTOR, () => db.query('select public.wni_commit_room(null, null, null, null, null, null, null)'))).rejects.toThrow(/permission denied/i);
  });

  it('rejects human/bot role changes, foreign humans and computer roster changes by a nonhost', async () => {
    const bot = player(PLAYER_C, 'Komputer', 2, true);
    const initial = [player(ACTOR, 'Ayu'), bot];
    expect((await commit({ actor: ACTOR, requestId: 'create-bot', expectedRevision: 0, record: record('ABC123', 1, initial) })).status).toBe('committed');
    const roster = [...initial, player(PLAYER_B, 'Bima', 1)];
    expect((await commit({ actor: PLAYER_B, requestId: 'join-b', expectedRevision: 1, record: record('ABC123', 2, roster) })).status).toBe('committed');
    const attempt = (id: string, players: typeof roster, actor = ACTOR) => commit({ actor, requestId: id, expectedRevision: 2, record: record('ABC123', 3, players) });
    expect((await attempt('flip-bot', roster.map((p) => p.id === PLAYER_C ? player(PLAYER_C, 'Fake human', 2) : p))).status).toBe('conflict');
    expect((await attempt('flip-human', roster.map((p) => p.id === PLAYER_B ? player(PLAYER_B, 'Fake bot', 1, true) : p))).status).toBe('conflict');
    const other = player('40000000-0000-4000-8000-000000000004', 'Other', 3, true);
    expect((await attempt('sneak-bot', [...roster, other], PLAYER_B)).status).toBe('conflict');
    expect((await attempt('remove-bot', roster.filter((p) => !p.isBot), PLAYER_B)).status).toBe('conflict');
    expect((await attempt('sneak-human', [...roster, player(other.id, 'Other', 3)])).status).toBe('seat_conflict');
    expect((await commit({ actor: ACTOR, requestId: 'reassign-host', expectedRevision: 2, record: { ...record('ABC123', 3, roster), hostId: PLAYER_B } })).status).toBe('conflict');
    expect((await commit({ actor: ACTOR, requestId: 'start-roster', expectedRevision: 2, record: record('ABC123', 3, roster, 'playing') })).status).toBe('committed');
    expect((await commit({ actor: ACTOR, requestId: 'bot-after-start', expectedRevision: 3, record: record('ABC123', 4, [...roster, other], 'playing') })).status).toBe('conflict');
  });

  it('allows only an exact old-host removal handoff and cleans the departed private rows', async () => {
    expect((await createRoom()).status).toBe('committed');
    const two = [player(ACTOR, 'Ayu'), player(PLAYER_B, 'Bima', 1)];
    expect((await commit({ actor: PLAYER_B, requestId: 'join-b', expectedRevision: 1, record: record('ABC123', 2, two) })).status).toBe('committed');
    const three = [...two, player(PLAYER_C, 'Citra', 2)];
    expect((await commit({ actor: PLAYER_C, requestId: 'join-c', expectedRevision: 2, record: record('ABC123', 3, three) })).status).toBe('committed');

    const retainedSwap = { ...record('ABC123', 4, three), hostId: PLAYER_B };
    expect((await commit({ actor: ACTOR, requestId: 'retained-swap', expectedRevision: 3, record: retainedSwap })).status).toBe('conflict');
    const outsiderTransfer = { ...record('ABC123', 4, three.slice(1)), hostId: PLAYER_B };
    expect((await commit({ actor: PLAYER_D, requestId: 'outsider-transfer', expectedRevision: 3, record: outsiderTransfer })).status).toBe('conflict');
    const extraRemoval = { ...record('ABC123', 4, [three[1]]), hostId: PLAYER_B };
    expect((await commit({ actor: ACTOR, requestId: 'extra-removal', expectedRevision: 3, record: extraRemoval })).status).toBe('conflict');
    const extraAddition = { ...record('ABC123', 4, [...three.slice(1), player(PLAYER_D, 'Dedi', 3)]), hostId: PLAYER_B };
    expect((await commit({ actor: ACTOR, requestId: 'extra-addition', expectedRevision: 3, record: extraAddition })).status).toBe('conflict');

    expect((await commit({ actor: ACTOR, requestId: 'host-handoff', expectedRevision: 3, record: outsiderTransfer })).status).toBe('committed');
    const saved = await db.query<{ host_id: string; members: number; views: number; old_members: number; old_views: number }>(`
      select
        record ->> 'hostId' as host_id,
        (select count(*)::int from wni_private.members where room_code = 'ABC123') as members,
        (select count(*)::int from public.wni_room_views where room_code = 'ABC123') as views,
        (select count(*)::int from wni_private.members where user_id = $1) as old_members,
        (select count(*)::int from public.wni_room_views where user_id = $1) as old_views
      from wni_private.rooms where code = 'ABC123'
    `, [ACTOR]);
    expect(saved.rows[0]).toEqual({ host_id: PLAYER_B, members: 2, views: 2, old_members: 0, old_views: 0 });

    const bot = player(PLAYER_D, 'Komputer', 3, true);
    const successorRoster = [...three.slice(1), bot];
    const successorRecord = { ...record('ABC123', 5, successorRoster), hostId: PLAYER_B };
    expect((await commit({ actor: PLAYER_B, requestId: 'successor-add-bot', expectedRevision: 4, record: successorRecord })).status).toBe('committed');
  });
});
