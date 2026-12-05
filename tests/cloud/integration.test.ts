import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createCloudService } from '../../packages/cloud/src/index.ts';
import type { CloudCommand } from '../../packages/cloud/src/types.ts';
import { createPgCloudStore } from './helpers/pg-cloud-store.ts';

const A = '10000000-0000-4000-8000-000000000001';
const B = '20000000-0000-4000-8000-000000000002';
const C = '30000000-0000-4000-8000-000000000003';
const D = '40000000-0000-4000-8000-000000000004';

const command = (
  event: string,
  requestId: string,
  code?: string,
  payload?: unknown,
): CloudCommand => ({
  event,
  requestId,
  ...(code ? { code } : {}),
  ...(payload === undefined ? {} : { payload }),
});

describe('cloud service -> RPC adapter -> PostgreSQL integration', () => {
  let fixture: Awaited<ReturnType<typeof createPgCloudStore>>;

  beforeAll(async () => {
    fixture = await createPgCloudStore();
  }, 30_000);

  beforeEach(async () => {
    await fixture.db.exec(`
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
    await fixture?.close();
  });

  it('runs a private three-player lifecycle through the actual SQL contract', async () => {
    const clock = { value: 1_800_000_000_000 };
    const service = createCloudService(fixture.store, {
      now: () => clock.value,
      rng: () => 0.173,
      makeCode: () => 'ABC234',
    });

    const created = await service.execute(
      A,
      command('room:create', 'create-a001', undefined, { name: 'Ani', character: 0 }),
    );
    expect(created).toMatchObject({ ok: true, room: { code: 'ABC234', revision: 1 } });

    expect(await service.execute(
      B,
      command('room:join', 'join-b001', 'ABC234', { name: 'Budi', character: 1 }),
    )).toMatchObject({ ok: true, room: { myPlayerId: B, revision: 2 } });
    expect(await service.execute(
      C,
      command('room:join', 'join-c001', 'ABC234', { name: 'Citra', character: 2 }),
    )).toMatchObject({ ok: true, room: { myPlayerId: C, revision: 3 } });

    for (const [actor, requestId] of [
      [A, 'ready-a001'],
      [B, 'ready-b001'],
      [C, 'ready-c001'],
    ] as const) {
      const ready = await service.execute(
        actor,
        command('room:ready', requestId, 'ABC234', { ready: true }),
      );
      expect(ready.ok).toBe(true);
    }

    const started = await service.execute(
      A,
      command('room:start', 'start-a001', 'ABC234', { firstPlayerId: A }),
    );
    expect(started).toMatchObject({
      ok: true,
      room: {
        status: 'playing',
        myPlayerId: A,
        game: { decision: { kind: 'roll', playerId: A } },
      },
    });

    const startedVersion = started.room!.game!.version;
    const rollCommand = command('game:action', 'roll-a001', 'ABC234', {
      version: startedVersion,
      action: { type: 'roll' },
    });
    const rolled = await service.execute(A, rollCommand);
    expect(rolled.ok).toBe(true);
    expect(rolled.room!.game!.version).toBeGreaterThan(startedVersion);

    const afterRoll = await fixture.store.loadRoom('ABC234');
    expect(afterRoll?.game?.decks.takdir.length).toBeGreaterThan(0);
    const revisionAfterRoll = afterRoll!.revision;

    const duplicate = await service.execute(A, rollCommand);
    expect(duplicate).toEqual(rolled);
    expect((await fixture.store.loadRoom('ABC234'))!.revision).toBe(revisionAfterRoll);

    const stale = await service.execute(
      A,
      command('game:action', 'stale-a001', 'ABC234', {
        version: startedVersion,
        action: { type: 'roll' },
      }),
    );
    expect(stale).toMatchObject({ ok: false });
    expect(stale.error).toMatch(/kedaluwarsa/i);

    const refreshedService = createCloudService(fixture.store, {
      now: () => clock.value,
      rng: () => 0.173,
      makeCode: () => 'ZZZ999',
    });
    const resumedB = await refreshedService.execute(
      B,
      command('room:resume', 'resume-b001'),
    );
    expect(resumedB).toMatchObject({
      ok: true,
      room: { code: 'ABC234', myPlayerId: B, status: 'playing' },
    });
    expect(resumedB.room!.game).not.toHaveProperty('decks');
    expect(resumedB.room!.game).not.toHaveProperty('queue');
    expect(resumedB.room!.game!.players.every((entry) => !Object.hasOwn(entry, 'hand'))).toBe(true);
    expect(Array.isArray(resumedB.room!.game!.ownHand)).toBe(true);

    const persistedViews = await fixture.db.query<{
      user_id: string;
      view: { myPlayerId: string; game?: Record<string, unknown> };
    }>(
      'select user_id, view from public.wni_room_views order by user_id',
    );
    expect(persistedViews.rows).toHaveLength(3);
    for (const projection of persistedViews.rows) {
      expect(projection.view.myPlayerId).toBe(projection.user_id);
      expect(projection.view.game).not.toHaveProperty('decks');
      expect(projection.view.game).not.toHaveProperty('queue');
    }

    expect((await service.execute(
      B,
      command('room:leave', 'leave-b001', 'ABC234'),
    )).ok).toBe(true);
    expect((await service.execute(
      C,
      command('room:leave', 'leave-c001', 'ABC234'),
    )).ok).toBe(true);

    const rankings = await refreshedService.execute(
      A,
      command('room:resume', 'resume-a001'),
    );
    expect(rankings).toMatchObject({
      ok: true,
      room: {
        status: 'finished',
        game: { status: 'finished', winnerId: A },
      },
    });
    expect(rankings.room!.game!.eliminated).toEqual(expect.arrayContaining([B, C]));

    const rematch = await service.execute(
      A,
      command('room:rematch', 'rematch001', 'ABC234'),
    );
    expect(rematch).toMatchObject({
      ok: true,
      room: { status: 'lobby', game: null, players: [{ id: A }] },
    });

    expect((await service.execute(
      B,
      command('room:join', 'join-b002', 'ABC234', { name: 'Budi', character: 1 }),
    )).ok).toBe(true);
    expect(await service.execute(
      A,
      command('room:abandon', 'abandon001', 'ABC234'),
    )).toEqual({ ok: true, closed: { code: 'ABC234', reason: 'host_closed' } });

    expect(await fixture.store.findRoom(A)).toBeNull();
    expect(await fixture.store.findRoom(B)).toBeNull();
    expect(await fixture.store.findRoom(C)).toBeNull();
    const released = await fixture.db.query<{ members: number; views: number }>(`
      select
        (select count(*)::int from wni_private.members) as members,
        (select count(*)::int from public.wni_room_views) as views
    `);
    expect(released.rows[0]).toEqual({ members: 0, views: 0 });
  });

  it('resigns the active host and atomically transfers SQL ownership, seats, and projections', async () => {
    const service = createCloudService(fixture.store, { now: () => 1_800_000_000_000, rng: () => 0, makeCode: () => 'ABC234' });
    await service.execute(A, command('room:create', 'host-create', undefined, { name: 'Ani', character: 0 }));
    for (const [actor, character] of [[B, 1], [C, 2]] as const) {
      await service.execute(actor, command('room:join', `host-join${character}`, 'ABC234', { name: `Player${character}`, character }));
    }
    for (const actor of [A, B, C]) await service.execute(actor, command('room:ready', `host-ready${actor}`, 'ABC234', { ready: true }));
    expect((await service.execute(A, command('room:start', 'host-start', 'ABC234', {}))).room?.status).toBe('playing');

    expect(await service.execute(A, command('room:leave', 'host-leave', 'ABC234'))).toEqual({ ok: true });
    expect(await fixture.store.loadRoom('ABC234')).toMatchObject({
      status: 'playing', hostId: B,
      players: [{ id: B }, { id: C }],
      game: { players: [{ id: A, status: 'bankrupt' }, { id: B, status: 'active' }, { id: C, status: 'active' }] },
    });
    const remaining = await fixture.db.query<{ members: number; views: number }>(`select (select count(*)::int from wni_private.members) as members, (select count(*)::int from public.wni_room_views) as views`);
    expect(remaining.rows[0]).toEqual({ members: 2, views: 2 });
    const restarted = createCloudService(fixture.store, { now: () => 1_800_000_001_000 });
    expect(await restarted.execute(B, command('room:heartbeat', 'host-live', 'ABC234'))).toMatchObject({ ok: true, room: { hostId: B } });
  });

  it.each(['outsider join', 'member heartbeat'] as const)('commits an expired-host handoff through SQL when triggered by an %s', async (trigger) => {
    const clock = { value: 1_800_000_000_000 };
    const service = createCloudService(fixture.store, { now: () => clock.value, makeCode: () => 'ABC234' });
    await service.execute(A, command('room:create', 'lease-create', undefined, { name: 'Ani', character: 0 }));
    await service.execute(B, command('room:join', 'lease-joinb', 'ABC234', { name: 'Budi', character: 1 }));
    clock.value += 89_000;
    expect((await service.execute(D, command('room:ready', 'lease-outsider', 'ABC234', { ready: true }))).ok).toBe(false);
    expect((await fixture.store.loadRoom('ABC234'))?.status).toBe('lobby');

    clock.value += 2_000;
    const response = trigger === 'outsider join'
      ? await service.execute(D, command('room:join', 'lease-joind', 'ABC234', { name: 'Dedi', character: 2 }))
      : await service.execute(B, command('room:heartbeat', 'lease-heartb', 'ABC234'));
    expect(response).toMatchObject({ ok: true, room: { code: 'ABC234', hostId: B } });
    expect(await fixture.store.loadRoom('ABC234')).toMatchObject({
      status: 'lobby', hostId: B,
      players: trigger === 'outsider join' ? [{ id: B }, { id: D }] : [{ id: B }],
    });
    const remaining = await fixture.db.query<{ members: number; views: number }>(`select (select count(*)::int from wni_private.members) as members, (select count(*)::int from public.wni_room_views) as views`);
    expect(remaining.rows[0]).toEqual(trigger === 'outsider join' ? { members: 2, views: 2 } : { members: 1, views: 1 });
    expect(await service.execute(B, command('room:resume', 'lease-resume', 'ABC234'))).toMatchObject({ ok: true, room: { hostId: B } });
  });

  it('purges a database-expired room before assigning the account a new seat', async () => {
    const service = createCloudService(fixture.store, {
      now: () => 1_800_000_000_000,
      rng: () => 0.25,
      makeCode: () => 'ABC234',
    });
    expect((await service.execute(
      A,
      command('room:create', 'create-old1', undefined, { name: 'Ani', character: 0 }),
    )).ok).toBe(true);

    await fixture.db.query(`
      update wni_private.rooms
      set expires_at = pg_catalog.clock_timestamp() - interval '1 second'
      where code = 'ABC234'
    `);
    expect(await fixture.store.findRoom(A)).toBeNull();

    const recreate = createCloudService(fixture.store, {
      now: () => 1_800_000_001_000,
      rng: () => 0.25,
      makeCode: () => 'DEF567',
    });
    const recreated = await recreate.execute(
      A,
      command('room:create', 'create-new1', undefined, { name: 'Ani', character: 0 }),
    );
    expect(recreated).toMatchObject({
      ok: true,
      room: { code: 'DEF567', myPlayerId: A },
    });
    expect(await fixture.store.findRoom(A)).toBe('DEF567');

    const rooms = await fixture.db.query<{ code: string }>(
      'select code from wni_private.rooms order by code',
    );
    expect(rooms.rows).toEqual([{ code: 'DEF567' }]);
  });
});
