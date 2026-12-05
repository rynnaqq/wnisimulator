import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createCloudService } from '../../packages/cloud/src/index.ts';
import { createPgCloudStore } from '../cloud/helpers/pg-cloud-store.ts';

const A = '10000000-0000-4000-8000-000000000001';
const B = '20000000-0000-4000-8000-000000000002';
const req = (event: string, requestId: string, payload?: unknown, code = 'ABC234') => ({ event, requestId, ...(event === 'room:create' ? {} : { code }), ...(payload === undefined ? {} : { payload }) });

describe('authoritative cloud computers', () => {
  let fixture: Awaited<ReturnType<typeof createPgCloudStore>>;
  const clock = { value: 1_800_000_000_000 };
  const service = () => createCloudService(fixture.store, { now: () => clock.value, rng: () => 0.25, makeCode: () => 'ABC234' });
  beforeAll(async () => { fixture = await createPgCloudStore(); }, 30_000);
  beforeEach(async () => { clock.value = 1_800_000_000_000; await fixture.db.exec('truncate public.wni_room_views, wni_private.members, wni_private.rooms, wni_private.requests, wni_private.rate_limits cascade'); });
  afterAll(async () => { await fixture?.close(); });

  it('atomically creates a solo room without Auth identities or projections for computers', async () => {
    const result = await service().execute(A, req('room:create', 'create-solo', { name: 'Host', character: 0, bots: 2 }));
    expect(result).toMatchObject({ ok: true, room: { players: [{ id: A }, { isBot: true, ready: true, connected: true }, { isBot: true, ready: true, connected: true }] } });
    expect((await fixture.db.query('select user_id from wni_private.members')).rows).toEqual([{ user_id: A }]);
    expect((await fixture.db.query('select user_id from public.wni_room_views')).rows).toEqual([{ user_id: A }]);
    expect(await fixture.store.findRoom(result.room!.players[1].id)).toBeNull();
  });
  it('starts with one human and one computer because both seats count toward the two-player minimum', async () => {
    const s = service();
    const created = await s.execute(A, req('room:create', 'create-duo', { name: 'Host', character: 0, bots: 1 }));
    await s.execute(A, req('room:ready', 'ready-duo', { ready: true }));

    const started = await s.execute(A, req('room:start', 'start-duo', { firstPlayerId: A }));

    expect(started).toMatchObject({ ok: true, room: { status: 'playing' } });
    expect(started.room?.game?.players).toHaveLength(2);
  });
  it('allows only a lobby host to add or remove computers, at most five seats', async () => {
    const s = service();
    const created = await s.execute(A, req('room:create', 'create-mixed', { name: 'Host', character: 0 }));
    expect(created.ok).toBe(true);
    await s.execute(B, req('room:join', 'join-human', { name: 'Friend', character: 1 }));
    expect((await s.execute(B, req('room:add-bot', 'forged-add'))).ok).toBe(false);
    for (let i = 0; i < 3; i++) expect((await s.execute(A, req('room:add-bot', `add-bot-${i}`))).ok).toBe(true);
    expect((await s.execute(A, req('room:add-bot', 'add-bot-full'))).ok).toBe(false);
    expect((await s.execute(A, req('room:remove-bot', 'remove-human', { playerId: B }))).ok).toBe(false);
    const current = await fixture.store.loadRoom('ABC234');
    const bot = current!.players.find((p) => p.isBot)!;
    expect((await s.execute(B, req('room:remove-bot', 'remove-other', { playerId: bot.id }))).ok).toBe(false);
    expect((await s.execute(A, req('room:remove-bot', 'remove-own', { playerId: bot.id }))).room?.players).toHaveLength(4);
  });
  it('advances only one due legal bot action despite concurrent heartbeats, preserving CAS and privacy', async () => {
    const s = service();
    const created = await s.execute(A, req('room:create', 'create-solo', { name: 'Host', character: 0, bots: 2 }));
    await s.execute(A, req('room:ready', 'ready-host', { ready: true }));
    const bot = created.room!.players[1];
    const started = await s.execute(A, req('room:start', 'start-bot', { firstPlayerId: bot.id }));
    expect(started.ok).toBe(true);
    expect(started.room?.botActionAt).toBe(clock.value + 900);
    expect(started.room?.game?.decision.options).toEqual([]);
    expect((await s.execute(A, req('room:heartbeat', 'not-due-yet'))).room?.game?.version).toBe(0);
    expect((await s.execute(bot.id, req('game:action', 'forge-bot-id', { version: 0, action: { type: 'roll' } }))).code).toBe('INVALID_SESSION');
    clock.value += 900;
    const results = await Promise.all([s.execute(A, req('room:heartbeat', 'due-heart-1')), s.execute(A, req('room:heartbeat', 'due-heart-2'))]);
    expect(results.every((result) => result.ok)).toBe(true);
    expect((await fixture.store.loadRoom('ABC234'))?.game?.version).toBe(1);
    expect((await s.execute(A, req('room:heartbeat', 'due-heart-1'))).room?.game?.version).toBe(1);
    clock.value += 900;
    expect((await s.execute(A, req('room:resume', 'next-bot-action'))).room?.game?.version).toBe(2);
    expect((await s.execute(A, req('room:add-bot', 'add-after-start'))).ok).toBe(false);
    expect(JSON.stringify(results[0].room)).not.toContain('decks');
  });
  it('cleans up computers when the last human leaves without showing the voluntary leaver a cancellation', async () => {
    const s = service();
    const created = await s.execute(A, req('room:create', 'create-solo', { name: 'Host', character: 0, bots: 2 }));
    await s.execute(A, req('room:ready', 'ready-host', { ready: true }));
    await s.execute(A, req('room:start', 'start-bot', { firstPlayerId: created.room!.players[1].id }));
    expect(await s.execute(A, req('room:leave', 'leave-host'))).toEqual({ ok: true });
    clock.value += 10_000;
    expect(await s.execute(A, req('room:heartbeat', 'after-closure'))).toEqual({ ok: true, closed: { code: 'ABC234', reason: 'host_left' } });
    expect(await fixture.store.loadRoom('ABC234')).toMatchObject({ status: 'abandoned', game: null, players: [] });
  });
  it('persists a quiz deadline and private projections through the PostgreSQL RPC contract', async () => {
    const s = service();
    await s.execute(A, req('room:create', 'quiz-create', { name: 'Host', character: 0, bots: 1 }));
    await s.execute(B, req('room:join', 'quiz-join', { name: 'Friend', character: 2 }));
    await s.execute(A, req('room:ready', 'quiz-ready-a', { ready: true }));
    await s.execute(B, req('room:ready', 'quiz-ready-b', { ready: true }));
    expect((await s.execute(A, req('room:start', 'quiz-start-match', { firstPlayerId: A }))).ok).toBe(true);
    const record = (await fixture.store.loadRoom('ABC234'))!;
    const game = record.game!;
    game.players[0].jailed = true;
    game.players[0].position = 10;
    game.decision = { playerId: A, kind: 'jail', title: '', description: '', options: [{ id: 'start', label: '', action: { type: 'jail_quiz_start' } }] };
    await fixture.db.query('update wni_private.rooms set record = $1::jsonb where code = $2', [JSON.stringify(record), 'ABC234']);
    const command = req('game:action', 'quiz-open-question', { version: game.version, action: { type: 'jail_quiz_start' } });
    const opened = await s.execute(A, command);
    expect(opened.ok).toBe(true);
    const deadline = clock.value + 10_000;
    expect(opened.room?.game?.jailQuiz).toMatchObject({ expiresAt: deadline, attempt: 1 });
    const saved = (await fixture.store.loadRoom('ABC234'))!.game!;
    expect(saved.jailQuiz?.order).toHaveLength(4);
    expect(saved.jailQuiz?.questionId).toMatch(/^hist_/);
    expect((await s.execute(A, command)).room?.game?.jailQuiz?.id).toBe(saved.jailQuiz!.id);
    const views = async () => (await fixture.db.query<{ user_id: string; view: { game: Record<string, unknown> } }>('select user_id, view from public.wni_room_views order by user_id')).rows;
    const activeViews = await views();
    expect(activeViews).toHaveLength(2);
    const owner = activeViews.find(row => row.user_id === A)!.view.game;
    const observer = activeViews.find(row => row.user_id === B)!.view.game;
    expect(owner.jailQuiz).toMatchObject({ expiresAt: deadline });
    expect(JSON.stringify(owner)).not.toMatch(/answerIndex|questionId|"order"/);
    expect(observer.jailQuiz).toBeUndefined();
    expect(JSON.stringify(observer)).not.toContain(opened.room!.game!.jailQuiz!.question);
    clock.value += 9_000;
    expect((await s.execute(A, req('room:resume', 'quiz-reconnect'))).room?.game?.jailQuiz?.expiresAt).toBe(deadline);
    clock.value = deadline;
    expect((await s.execute(B, req('room:heartbeat', 'quiz-observer-expire'))).ok).toBe(true);
    const expired = (await fixture.store.loadRoom('ABC234'))!.game!;
    expect(expired).toMatchObject({ version: saved.version + 1, jailQuizResult: { outcome: 'timeout', attemptsUsed: 1 } });
    expect(expired.jailQuiz).toBeUndefined();
    expect(expired.players[0].jailAttempts).toBe(1);
    const finalViews = await views();
    expect(finalViews.find(row => row.user_id === A)!.view.game.jailQuizResult).toMatchObject({ outcome: 'timeout' });
    expect(finalViews.find(row => row.user_id === B)!.view.game.jailQuizResult).toBeUndefined();
    expect((await s.execute(A, req('room:heartbeat', 'quiz-repeat-expire'))).room?.game?.version).toBe(expired.version);
  });
  it('returns the turn to humans in a two-human mixed game and never steps a human decision', async () => {
    let calls = 0;
    const s = createCloudService(fixture.store, { now: () => clock.value, rng: () => (calls++ % 6) / 6, makeCode: () => 'ABC234' });
    const created = await s.execute(A, req('room:create', 'create-mixed', { name: 'Host', character: 0, bots: 1 }));
    await s.execute(B, req('room:join', 'join-mixed-human', { name: 'Friend', character: 2 }));
    await s.execute(A, req('room:ready', 'ready-host', { ready: true }));
    await s.execute(B, req('room:ready', 'ready-friend', { ready: true }));
    const bot = created.room!.players[1];
    let result = await s.execute(A, req('room:start', 'mixed-start', { firstPlayerId: bot.id }));
    for (let i = 0; i < 20 && result.room?.game?.decision.playerId === bot.id; i++) {
      clock.value += 900;
      result = await s.execute(A, req('room:heartbeat', `mixed-step-${i}`));
      expect(result.ok).toBe(true);
    }
    expect(result.room?.game?.decision.playerId).not.toBe(bot.id);
    expect(result.room?.botActionAt).toBeUndefined();
    const version = result.room!.game!.version;
    clock.value += 900;
    expect((await s.execute(A, req('room:heartbeat', 'human-wait'))).room?.game?.version).toBe(version);
  });
  it('closes an expired human host lease even though computer seats always appear connected', async () => {
    const s = service();
    const created = await s.execute(A, req('room:create', 'create-solo', { name: 'Host', character: 0, bots: 2 }));
    await s.execute(A, req('room:ready', 'ready-host', { ready: true }));
    await s.execute(A, req('room:start', 'start-bot', { firstPlayerId: created.room!.players[1].id }));
    clock.value += 90_001;
    expect(await s.execute(A, req('room:resume', 'expired-bot-match'))).toEqual({ ok: true, closed: { code: 'ABC234', reason: 'host_timeout' } });
    expect((await fixture.db.query('select user_id from wni_private.members')).rows).toEqual([]);
    expect((await fixture.store.loadRoom('ABC234'))?.nextBotActionAt).toBeUndefined();
  });
});
