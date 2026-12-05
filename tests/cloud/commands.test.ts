import { describe, expect, it } from 'vitest';
import { createCloudService } from '../../packages/cloud/src/index.ts';
import { HISTORY_QUESTIONS } from '../../packages/game/src/history-questions.ts';
import type {
  CloudRoom, CloudStore, CommitInput, CommitResult, Projection, SavedRequest,
} from '../../packages/cloud/src/types.ts';

const A = '00000000-0000-4000-8000-000000000001';
const B = '00000000-0000-4000-8000-000000000002';
const C = '00000000-0000-4000-8000-000000000003';
const D = '00000000-0000-4000-8000-000000000004';
const E = '00000000-0000-4000-8000-000000000005';
const F = '00000000-0000-4000-8000-000000000006';

const clone = <T>(value: T): T => structuredClone(value);

class MemoryStore implements CloudStore {
  rooms = new Map<string, CloudRoom>();
  requests = new Map<string, SavedRequest>();
  projections = new Map<string, Projection>();
  memberships = new Map<string, string>();
  rateAllowed = true;
  conflicts = 0;
  commitCalls = 0;
  private gate: Promise<void> = Promise.resolve();

  async findRoom(userId: string) { return this.memberships.get(userId) ?? null; }
  async loadRoom(code: string) { return clone(this.rooms.get(code) ?? null); }
  async readRequest(userId: string, requestId: string) {
    return clone(this.requests.get(`${userId}:${requestId}`) ?? null);
  }
  async rateLimit() { return this.rateAllowed; }

  async commit(input: CommitInput): Promise<CommitResult> {
    let release!: () => void;
    const previous = this.gate;
    this.gate = new Promise<void>((resolve) => { release = resolve; });
    await previous;
    try {
      this.commitCalls += 1;
      const requestKey = `${input.actor}:${input.requestId}`;
      const saved = this.requests.get(requestKey);
      if (saved) {
        return saved.fingerprint === input.fingerprint
          ? { status: 'duplicate', response: clone(saved.response), fingerprint: saved.fingerprint }
          : { status: 'request_mismatch' };
      }
      if (this.conflicts > 0) {
        this.conflicts -= 1;
        return { status: 'conflict' };
      }
      const current = this.rooms.get(input.record.code);
      if ((current?.revision ?? 0) !== input.expectedRevision) return { status: 'conflict' };
      const occupied = this.memberships.get(input.actor);
      if (input.record.players.some((player) => player.id === input.actor) && occupied && occupied !== input.record.code) {
        return { status: 'seat_conflict' };
      }
      this.rooms.set(input.record.code, clone(input.record));
      for (const [userId, roomCode] of [...this.memberships]) {
        if (roomCode === input.record.code && !input.record.players.some((player) => player.id === userId)) {
          this.memberships.delete(userId);
          this.projections.delete(userId);
        }
      }
      for (const player of input.record.players) this.memberships.set(player.id, input.record.code);
      for (const view of input.views) this.projections.set(view.user_id, clone(view));
      this.requests.set(requestKey, { fingerprint: input.fingerprint, response: clone(input.response) });
      return { status: 'committed' };
    } finally {
      release();
    }
  }
}

const command = (event: string, requestId: string, code?: string, payload?: unknown) => ({
  event, requestId, ...(code ? { code } : {}), ...(payload === undefined ? {} : { payload }),
});

it('shows only server-verified admin badges and freezes published card copy when starting', async () => {
  const store = new MemoryStore();
  let published = { 'main-dukun': { title: 'Konsultan Nasib', text: 'Cerita uji warga.', tag: 'Uji', icon: 'takdir', sourceNote: 'Uji editorial.' } };
  const service = createCloudService(store, {
    rng: () => 0, makeCode: () => 'ADM234', trustedActor: { id: A, isAdmin: true, showAdminBadge: true },
    loadCardCopies: async () => structuredClone(published),
  });
  const forged = await service.execute(A, command('room:create', 'admin-forged1', undefined, { name: 'Ayu', character: 0, isAdmin: true }));
  expect(forged).toMatchObject({ ok: false, code: 'VALIDATION' });
  const created = await service.execute(A, command('room:create', 'admin-create1', undefined, { name: 'Ayu', character: 0, bots: 2 }));
  expect(created.room!.players[0].isAdmin).toBe(true);
  expect(created.room!.players.slice(1).every(player => !player.isAdmin)).toBe(true);
  const hidden = createCloudService(store, { trustedActor: { id: A, isAdmin: true, showAdminBadge: false } });
  const hiddenView = await hidden.execute(A, command('room:heartbeat', 'admin-hidden1', 'ADM234'));
  expect(hiddenView.room!.players[0].isAdmin).toBeUndefined();
  await service.execute(A, command('room:ready', 'admin-ready01', 'ADM234', { ready: true }));
  const started = await service.execute(A, command('room:start', 'admin-start01', 'ADM234', {}));
  expect(started.room!.game!.cardCopies!['main-dukun'].title).toBe('Konsultan Nasib');
  published['main-dukun'].title = 'Publikasi berikutnya';
  const revoked = createCloudService(store, { trustedActor: { id: A, isAdmin: false } });
  const refreshed = await revoked.execute(A, command('room:heartbeat', 'admin-heart01', 'ADM234'));
  expect(refreshed.room!.players[0].isAdmin).not.toBe(true);
  expect(refreshed.room!.game!.cardCopies!['main-dukun'].title).toBe('Konsultan Nasib');
});

it('starts with server-generated city values shared across seats and unchanged by resume', async () => {
  const store = new MemoryStore();
  const service = createCloudService(store, { rng: () => 0, makeCode: () => 'PRC234' });
  await service.execute(A, command('room:create', 'price-create1', undefined, { name: 'Ayu', character: 0, bots: 1 }));
  await service.execute(B, command('room:join', 'price-join001', 'PRC234', { name: 'Bima', character: 2 }));
  for (const actor of [A, B]) await service.execute(actor, command('room:ready', `price-ready-${actor}`, 'PRC234', { ready: true }));
  const started = await service.execute(A, command('room:start', 'price-start01', 'PRC234', {}));
  expect(Object.keys(started.room!.game!.propertyEconomy ?? {})).toHaveLength(25);
  expect(Object.keys(started.room!.game!.propertyCities ?? {})).toHaveLength(25);
  const cities = started.room!.game!.propertyCities!;
  expect(new Set(Object.values(cities).map(city => city.regionCode)).size).toBe(25);
  expect(started.room!.game!.propertyEconomy!.aceh.price).toBe(Math.round(cities.aceh.wage * .75 / 50_000) * 50_000);
  const resumed = await service.execute(B, command('room:resume', 'price-resume1', 'PRC234'));
  expect(resumed.room!.game!.propertyEconomy).toEqual(started.room!.game!.propertyEconomy);
  expect(resumed.room!.game!.propertyCities).toEqual(cities);
  expect(store.projections.get(A)?.view.game?.propertyCities).toEqual(store.projections.get(B)?.view.game?.propertyCities);
  expect(store.projections.get(A)?.view.game?.propertyEconomy).toEqual(store.projections.get(B)?.view.game?.propertyEconomy);
  const forged = await service.execute(A, command('room:start', 'price-forged1', 'PRC234', { propertyEconomy: { aceh: { price: 1 } } }));
  expect(forged).toMatchObject({ ok: false, code: 'VALIDATION' });
  expect(await service.execute(A, command('room:start', 'cities-forged1', 'PRC234', { propertyCities: { aceh: { name: 'Made up city' } } }))).toMatchObject({ ok: false, code: 'VALIDATION' });
});

it('accepts full 24-character account names through lobby and game creation', async () => {
  const store = new MemoryStore();
  const service = createCloudService(store, { rng: () => 0, makeCode: () => 'ABC234' });
  const name = 'AccountName_'.padEnd(24, 'X');
  const created = await service.execute(A, command('room:create', 'name-create1', undefined, { name, character: 0 }));
  expect(created).toMatchObject({ ok: true, room: { players: [{ name }] } });
  expect(await service.execute(B, command('room:join', 'name-bad001', 'ABC234', { name: 'X'.repeat(25), character: 1 }))).toMatchObject({ ok: false, code: 'VALIDATION' });
  await service.execute(B, command('room:join', 'name-joinb1', 'ABC234', { name: 'Another_Account', character: 1 }));
  await service.execute(C, command('room:join', 'name-joinc1', 'ABC234', { name: 'Third_Account', character: 2 }));
  for (const actor of [A, B, C]) await service.execute(actor, command('room:ready', `ready-${actor}`, 'ABC234', { ready: true }));
  const started = await service.execute(A, command('room:start', 'name-start1', 'ABC234', { firstPlayerId: A }));
  expect(started.ok).toBe(true);
  expect(started.room!.game!.players.find(player => player.id === A)?.name).toBe(name);
});

async function createAndJoin(store = new MemoryStore(), now = { value: 1_000_000 }) {
  const service = createCloudService(store, { now: () => now.value, rng: () => 0, makeCode: () => 'ABC234' });
  const created = await service.execute(A, command('room:create', 'create-a1', undefined, { name: 'Ani', character: 0 }));
  const code = created.room!.code;
  await service.execute(B, command('room:join', 'join-b001', code, { name: 'Budi', character: 1 }));
  await service.execute(C, command('room:join', 'join-c001', code, { name: 'Citra', character: 2 }));
  return { service, store, now, code };
}

async function readyAndStart(fixture: Awaited<ReturnType<typeof createAndJoin>>) {
  const { service, code } = fixture;
  await service.execute(A, command('room:ready', 'ready-a1', code, { ready: true }));
  await service.execute(B, command('room:ready', 'ready-b1', code, { ready: true }));
  await service.execute(C, command('room:ready', 'ready-c1', code, { ready: true }));
  return service.execute(A, command('room:start', 'start-a1', code, {}));
}

describe('portable Supabase room command service', () => {
  it('persists a quiz deadline, expires it once under concurrent answer/heartbeat and CAS retry, and resumes without resetting it', async () => {
    const fixture = await createAndJoin();
    await readyAndStart(fixture);
    const game = fixture.store.rooms.get(fixture.code)!.game!;
    game.players[0].jailed = true;
    game.players[0].position = 10;
    game.decision = { playerId: A, kind: 'jail', title: '', description: '', options: [{ id: 'start', label: '', action: { type: 'jail_quiz_start' } }] };
    const started = await fixture.service.execute(A, command('game:action', 'quiz-start-a', fixture.code, { version: game.version, action: { type: 'jail_quiz_start' } }));
    expect(started.ok).toBe(true);
    const version = started.room!.game!.version;
    expect(started.room?.game?.jailQuiz).toMatchObject({ serverNow: fixture.now.value, expiresAt: fixture.now.value + 10_000, attempt: 1 });
    fixture.now.value += 9_999;
    const before = await fixture.service.execute(A, command('room:resume', 'quiz-resume-a', fixture.code));
    expect(before.room?.game?.version).toBe(version);
    expect(before.room?.game?.jailQuiz?.expiresAt).toBe(1_010_000);
    const other = await fixture.service.execute(B, command('room:heartbeat', 'quiz-peer-b', fixture.code));
    expect(other.room?.game?.jailQuiz).toBeUndefined();
    expect(other.room?.game?.decision.options).toEqual([]);
    fixture.now.value += 1;
    fixture.store.conflicts = 1;
    const answer = command('game:action', 'quiz-late-answer-a', fixture.code, { version, action: started.room!.game!.decision.options[0].action });
    const results = await Promise.all([
      fixture.service.execute(A, answer),
      fixture.service.execute(B, command('room:heartbeat', 'quiz-expire-b', fixture.code)),
    ]);
    expect(results.some(result => result.ok)).toBe(true);
    const saved = fixture.store.rooms.get(fixture.code)!.game!;
    expect(saved).toMatchObject({ version: version + 1, decision: { kind: 'jail' }, jailQuizResult: { outcome: 'timeout', attemptsUsed: 1 } });
    expect(saved.players[0].jailAttempts).toBe(1);
    expect(saved.jailQuiz).toBeUndefined();
    expect(await fixture.service.execute(A, answer)).toMatchObject({
      ok: true,
      room: { revision: fixture.store.rooms.get(fixture.code)!.revision, game: { version: saved.version } },
    });
    expect(fixture.store.rooms.get(fixture.code)!.game!.players[0].jailAttempts).toBe(1);
  });

  it('commits three failed quiz attempts and the mandatory bail once, including a duplicate final answer', async () => {
    const fixture = await createAndJoin();
    await readyAndStart(fixture);
    const game = fixture.store.rooms.get(fixture.code)!.game!;
    game.players[0].jailed = true;
    game.decision = { playerId: A, kind: 'jail', title: '', description: '', options: [{ id: 'start', label: '', action: { type: 'jail_quiz_start' } }] };
    let lastRequest: ReturnType<typeof command>;
    let lastResponse;
    for (let attempt = 0; attempt < 3; attempt++) {
      const current = fixture.store.rooms.get(fixture.code)!.game!;
      const started = await fixture.service.execute(A, command('game:action', `quiz-start-${attempt}`, fixture.code, { version: current.version, action: { type: 'jail_quiz_start' } }));
      expect(started.ok).toBe(true);
      const privateState = fixture.store.rooms.get(fixture.code)!.game!;
      const question = HISTORY_QUESTIONS.find(question => question.id === privateState.jailQuiz!.questionId)!;
      const wrong = started.room!.game!.decision.options.find(option => option.label !== question.options[question.answerIndex])!;
      fixture.now.value += 500;
      lastRequest = command('game:action', `quiz-wrong-${attempt}`, fixture.code, { version: privateState.version, action: wrong.action });
      lastResponse = await fixture.service.execute(A, lastRequest);
      expect(lastResponse.ok).toBe(true);
    }
    const saved = fixture.store.rooms.get(fixture.code)!.game!;
    expect(saved.players[0]).toMatchObject({ cash: 18_500_000, jailed: false, jailAttempts: 0 });
    expect(saved).toMatchObject({ turn: 2, turnIndex: 1, stateCash: 1_500_000, jailQuizResult: { exhausted: true, penalty: 1_500_000 } });
    expect(await fixture.service.execute(A, lastRequest!)).toEqual(lastResponse);
    expect(fixture.store.rooms.get(fixture.code)!.game!.players[0].cash).toBe(18_500_000);
    expect(fixture.store.projections.get(B)!.view.game!.jailQuizResult).toBeUndefined();
  });

  it('upgrades a saved jail-roll action to the quiz before it can execute and rejects a forged clock', async () => {
    const fixture = await createAndJoin();
    await readyAndStart(fixture);
    const game = fixture.store.rooms.get(fixture.code)!.game!;
    game.players[0].jailed = true;
    game.decision = { playerId: A, kind: 'jail', title: '', description: '', options: [{ id: 'old', label: '', action: { type: 'jail_roll' } }] };
    const next = await fixture.service.execute(A, command('game:action', 'old-jail-roll', fixture.code, { version: game.version, action: { type: 'jail_roll' } }));
    expect(next.ok).toBe(true);
    expect(next.room?.game?.decision.options.map(option => option.action.type)).toEqual(['jail_quiz_start']);
    expect(next.room?.game?.dice).toEqual([]);
    const forged = await fixture.service.execute(A, command('game:action', 'forged-quiz-time', fixture.code, { version: next.room!.game!.version, action: { type: 'jail_quiz_start', now: 0 } }));
    expect(forged).toMatchObject({ ok: false, code: 'VALIDATION' });
  });

  it('automatically resumes consecutive saved skips once under concurrent requests and CAS retry', async () => {
    const fixture = await createAndJoin();
    await readyAndStart(fixture);
    const game = fixture.store.rooms.get(fixture.code)!.game!;
    game.version = 7;
    game.players.forEach(player => { player.skipTurns = 1; });
    game.players[2].position = -1;
    game.players[2].bekasiReturn = 12;
    game.decision = { playerId: A, kind: 'end', title: 'Giliran terlewat', description: '', options: [{ id: 'skip', label: '', action: { type: 'skip_turn' } }] };
    fixture.store.conflicts = 1;
    let randomCalls = 0;
    const service = createCloudService(fixture.store, { now: () => fixture.now.value, rng: () => { randomCalls += 1; return 0; } });
    const request = command('room:resume', 'skipped-resume-a', fixture.code);
    const results = await Promise.all([
      service.execute(A, request),
      service.execute(B, command('room:heartbeat', 'skipped-heart-b', fixture.code)),
    ]);
    expect(results.every(result => result.ok)).toBe(true);
    const saved = fixture.store.rooms.get(fixture.code)!.game!;
    expect(saved).toMatchObject({ version: 8, turn: 4, round: 2, turnIndex: 0, decision: { playerId: A, kind: 'roll' } });
    expect(saved.players.map(player => player.skipTurns)).toEqual([0, 0, 0]);
    expect(saved.players[2]).toMatchObject({ position: 12, bekasiReturn: null });
    expect(randomCalls).toBe(0);
    expect(await service.execute(A, request)).toMatchObject({
      ok: true,
      room: { revision: fixture.store.rooms.get(fixture.code)!.revision, game: { version: saved.version } },
    });
    for (const id of [A, B, C]) {
      const view = fixture.store.projections.get(id)!.view.game!;
      expect(view).toMatchObject({ turn: 4, turnIndex: 0, version: 8 });
      expect(view.decision.options.some(option => option.action.type === 'skip_turn')).toBe(false);
    }
    const stale = await service.execute(A, command('game:action', 'stale-skip-a', fixture.code, { version: 7, action: { type: 'skip_turn' } }));
    expect(stale.ok).toBe(false);
    expect(fixture.store.rooms.get(fixture.code)!.game!.turn).toBe(4);
  });

  it('recovers a saved end checkpoint once through concurrent resumes and rejects stale end commands', async () => {
    const fixture = await createAndJoin();
    await readyAndStart(fixture);
    const room = fixture.store.rooms.get(fixture.code)!;
    room.game!.version = 7;
    room.game!.players[0].hand = ['doa-orang-tua'];
    room.game!.decision = { playerId: A, kind: 'end', title: '', description: '', options: [{ id: 'end', label: '', action: { type: 'end_turn' } }] };
    fixture.store.conflicts = 1;
    let randomCalls = 0;
    const service = createCloudService(fixture.store, { now: () => fixture.now.value, rng: () => { randomCalls += 1; return 0; } });
    const resume = command('room:resume', 'legacy-resume-a', fixture.code);
    const results = await Promise.all([
      service.execute(A, resume),
      service.execute(B, command('room:heartbeat', 'legacy-heart-b', fixture.code)),
    ]);

    expect(results.every((result) => result.ok)).toBe(true);
    const saved = fixture.store.rooms.get(fixture.code)!;
    expect(saved.game).toMatchObject({ version: 8, turn: 2, turnIndex: 1, decision: { playerId: B, kind: 'roll' } });
    expect(randomCalls).toBe(0);
    expect(await service.execute(A, resume)).toMatchObject({
      ok: true,
      room: { revision: saved.revision, game: { version: saved.game!.version } },
    });
    const hostView = fixture.store.projections.get(A)!.view.game!;
    const nextView = fixture.store.projections.get(B)!.view.game!;
    expect(hostView.ownHand).toEqual(['doa-orang-tua']);
    expect(hostView.decision.options).toEqual([]);
    expect(nextView.ownHand).toEqual([]);
    expect(nextView.decision.options.map((option) => option.action.type)).toEqual(['roll']);
    expect(JSON.stringify(nextView)).not.toContain('doa-orang-tua');
    expect(nextView).not.toHaveProperty('queue');

    const stale = await service.execute(A, command('game:action', 'legacy-stale-end', fixture.code, { version: 7, action: { type: 'end_turn' } }));
    expect(stale.ok).toBe(false);
    expect(stale.room?.game?.version).toBe(8);
    const wrong = await service.execute(B, command('game:action', 'legacy-new-end', fixture.code, { version: 8, action: { type: 'end_turn' } }));
    expect(wrong.ok).toBe(false);
    expect(fixture.store.rooms.get(fixture.code)!.game!.turn).toBe(2);
  });

  it('runs a three-player authenticated lobby through start', async () => {
    const fixture = await createAndJoin();
    const started = await readyAndStart(fixture);

    expect(started.ok).toBe(true);
    expect(started.room?.status).toBe('playing');
    expect(started.room?.players).toHaveLength(3);
    expect(started.room?.revision).toBe(7);
    expect(started.room?.game?.version).toBe(0);
  });

  it('rejects malformed actors and forged or extra command fields', async () => {
    const store = new MemoryStore();
    const service = createCloudService(store, { makeCode: () => 'ABC234' });

    expect((await service.execute('not-a-uuid', command('room:create', 'create-a1', undefined, { name: 'Ani', character: 0 }))).code).toBe('INVALID_SESSION');
    expect((await service.execute(A, { ...command('room:create', 'create-a2', undefined, { name: 'Ani', character: 0 }), actor: B })).code).toBe('VALIDATION');
    expect((await service.execute(A, command('room:create', 'create-a3', undefined, { name: 'Ani', character: 0, userId: B }))).code).toBe('VALIDATION');
    const inherited = Object.create({ event: 'room:create', requestId: 'create-a4', payload: { name: 'Ani', character: 0 } });
    expect((await service.execute(A, inherited)).code).toBe('VALIDATION');
    expect(store.rooms.size).toBe(0);
  });

  it('stores a distinct private projection for each player', async () => {
    const fixture = await createAndJoin();
    await readyAndStart(fixture);
    const room = fixture.store.rooms.get(fixture.code)!;
    room.game!.players[0].hand = ['takdir-doa-orang-tua'];
    room.game!.players[1].hand = ['takdir-dukun', 'takdir-ahli-waris'];
    fixture.store.rooms.set(room.code, room);

    await fixture.service.execute(A, command('room:heartbeat', 'heart-a01', fixture.code));
    const a = fixture.store.projections.get(A)!.view.game!;
    const b = fixture.store.projections.get(B)!.view.game!;

    expect(a.ownHand).toEqual(['takdir-doa-orang-tua']);
    expect(b.ownHand).toEqual(['takdir-dukun', 'takdir-ahli-waris']);
    expect(JSON.stringify(a)).not.toContain('decks');
    expect(JSON.stringify(a)).not.toContain('queue');
    expect(a.players.map((player) => player.handCount)).toEqual([1, 2, 0]);
  });

  it('deduplicates a game action without rolling twice and rejects request ID reuse', async () => {
    const fixture = await createAndJoin();
    const started = await readyAndStart(fixture);
    let rngCalls = 0;
    const service = createCloudService(fixture.store, { now: () => fixture.now.value, rng: () => { rngCalls += 1; return 0; } });
    const roll = command('game:action', 'roll-req1', fixture.code, { version: started.room!.game!.version, action: { type: 'roll' } });

    const first = await service.execute(A, roll);
    const duplicate = await service.execute(A, roll);
    const mismatch = await service.execute(A, command('game:action', 'roll-req1', fixture.code, { version: 0, action: { type: 'resign' } }));
    const stale = await service.execute(A, command('game:action', 'roll-req2', fixture.code, { version: 0, action: { type: 'roll' } }));

    expect(first.ok).toBe(true);
    expect(duplicate).toEqual(first);
    expect(rngCalls).toBe(2);
    expect(mismatch).toMatchObject({ ok: false, code: 'VALIDATION' });
    expect(stale.ok).toBe(false);
    expect(stale.error).toContain('versi 1');
    expect(stale.room?.game?.version).toBe(1);
    expect(JSON.stringify(stale.room)).not.toContain('decks');
    expect(JSON.stringify(stale.room)).not.toContain('queue');
  });

  it('retries compare-and-swap conflicts at most four commits', async () => {
    const store = new MemoryStore();
    store.conflicts = 3;
    const service = createCloudService(store, { now: () => 1, makeCode: () => 'ABC234' });
    const response = await service.execute(A, command('room:create', 'create-a1', undefined, { name: 'Ani', character: 0 }));
    expect(response.ok).toBe(true);
    expect(store.commitCalls).toBe(4);

    const blocked = new MemoryStore();
    blocked.conflicts = 4;
    const blockedService = createCloudService(blocked, { now: () => 1, makeCode: () => 'ABC234' });
    expect(await blockedService.execute(A, command('room:create', 'create-a1', undefined, { name: 'Ani', character: 0 }))).toMatchObject({ ok: false, code: 'RETRYABLE' });
    expect(blocked.commitCalls).toBe(4);
  });

  it('replays server randomness when a non-game revision conflict retries an action', async () => {
    const fixture = await createAndJoin();
    const started = await readyAndStart(fixture);
    const values = [0, 0, 0.99, 0.99];
    let rngCalls = 0;
    const service = createCloudService(fixture.store, {
      now: () => fixture.now.value,
      rng: () => values[rngCalls++] ?? 0.5,
    });
    fixture.store.conflicts = 1;

    const response = await service.execute(A, command('game:action', 'roll-cas1', fixture.code, {
      version: started.room!.game!.version,
      action: { type: 'roll' },
    }));

    expect(response.room?.game?.dice).toEqual([1, 1]);
    expect(rngCalls).toBe(2);
  });

  it('serializes simultaneous joins and never exceeds five seats', async () => {
    const store = new MemoryStore();
    const service = createCloudService(store, { now: () => 1, makeCode: () => 'ABC234' });
    const created = await service.execute(A, command('room:create', 'create-a1', undefined, { name: 'A', character: 0 }));
    const code = created.room!.code;
    const results = await Promise.all([B, C, D, E, F].map((actor, index) => service.execute(actor, command('room:join', `join-00${index}`, code, { name: `P${index + 2}`, character: (index + 1) % 5 }))));

    expect(results.filter((result) => result.ok)).toHaveLength(4);
    expect(results.filter((result) => !result.ok)).toHaveLength(1);
    expect(store.rooms.get(code)?.players).toHaveLength(5);
  });

  it('does not expose a started room when an outsider tries to join', async () => {
    const fixture = await createAndJoin();
    await readyAndStart(fixture);

    const response = await fixture.service.execute(D, command('room:join', 'join-d001', fixture.code, {
      name: 'Dedi', character: 3,
    }));

    expect(response).toMatchObject({ ok: false, error: 'Permainan sudah dimulai.' });
    expect(response.code).not.toBe('RETRYABLE');
    expect(response.room).toBeUndefined();
  });

  it('does not expose lobby membership when an outsider joins a full room', async () => {
    const fixture = await createAndJoin();
    await fixture.service.execute(D, command('room:join', 'join-d001', fixture.code, { name: 'Dedi', character: 3 }));
    await fixture.service.execute(E, command('room:join', 'join-e001', fixture.code, { name: 'Eka', character: 4 }));

    const response = await fixture.service.execute(F, command('room:join', 'join-f001', fixture.code, {
      name: 'Fani', character: 0,
    }));

    expect(response).toMatchObject({ ok: false, error: 'Ruang sudah penuh.' });
    expect(response.room).toBeUndefined();
  });

  it('converts asynchronous store failures into retryable responses', async () => {
    const store = new MemoryStore();
    store.loadRoom = async () => { throw new Error('database unavailable'); };
    const service = createCloudService(store);

    await expect(service.execute(A, command('room:resume', 'resume-a1', 'ABC234'))).resolves.toMatchObject({
      ok: false,
      code: 'RETRYABLE',
    });
  });

  it('resigns a player on leave, preserves history, and lets the host reopen a lobby', async () => {
    const fixture = await createAndJoin();
    const firstStart = await readyAndStart(fixture);
    expect(firstStart.room?.game?.matchId).toBe('ABC234:7');

    const left = await fixture.service.execute(C, command('room:leave', 'leave-c01', fixture.code));
    await fixture.service.execute(B, command('room:leave', 'leave-b01', fixture.code));
    const afterLeave = fixture.store.rooms.get(fixture.code)!;
    expect(left).toEqual({ ok: true });
    expect(afterLeave.players.map((player) => player.id)).toEqual([A]);
    expect(afterLeave.game?.players.find((player) => player.id === C)?.status).toBe('bankrupt');
    expect(afterLeave.game?.players.find((player) => player.id === B)?.status).toBe('bankrupt');
    expect(afterLeave.status).toBe('finished');

    const rematch = await fixture.service.execute(A, command('room:rematch', 'rematch1', fixture.code));
    expect(rematch).toMatchObject({ ok: true, room: { status: 'lobby' } });
    expect(rematch.room?.game).toBeNull();

    await fixture.service.execute(B, command('room:join', 'rematch-join-b', fixture.code, { name: 'Budi Baru', character: 1 }));
    await fixture.service.execute(C, command('room:join', 'rematch-join-c', fixture.code, { name: 'Citra Baru', character: 2 }));
    await fixture.service.execute(A, command('room:ready', 'rematch-ready-a', fixture.code, { ready: true }));
    await fixture.service.execute(B, command('room:ready', 'rematch-ready-b', fixture.code, { ready: true }));
    await fixture.service.execute(C, command('room:ready', 'rematch-ready-c', fixture.code, { ready: true }));
    const secondStart = await fixture.service.execute(A, command('room:start', 'rematch-start-a', fixture.code, {}));

    expect(secondStart.room?.game?.matchId).toBe('ABC234:16');
    expect(secondStart.room?.game?.matchId).not.toBe(firstStart.room?.game?.matchId);
  });

  it('preserves the host inside the grace period and transfers an expired lease to the first connected human', async () => {
    const fixture = await createAndJoin();
    fixture.now.value += 89_000;
    const resumed = await fixture.service.execute(B, command('room:heartbeat', 'heart-b01', fixture.code));
    expect(resumed.room?.hostId).toBe(A);
    expect(resumed.room?.players.find((player) => player.id === B)?.connected).toBe(true);
    fixture.now.value += 2_000;
    const transferred = await fixture.service.execute(B, command('room:heartbeat', 'heart-b02', fixture.code));
    expect(transferred).toMatchObject({ ok: true, room: { hostId: B, status: 'lobby' } });
    expect(fixture.store.rooms.get(fixture.code)?.players.map((player) => player.id)).toEqual([B, C]);
    expect(fixture.store.memberships.has(A)).toBe(false);
    expect(fixture.store.projections.has(A)).toBe(false);
  });

  it('renews the original host lease when it reconnects before the grace period ends', async () => {
    const fixture = await createAndJoin();
    fixture.now.value += 89_000;
    expect((await fixture.service.execute(A, command('room:resume', 'grace-resume-a', fixture.code))).room?.hostId).toBe(A);
    fixture.now.value += 2_000;

    expect((await fixture.service.execute(B, command('room:heartbeat', 'grace-heart-b', fixture.code))).room?.hostId).toBe(A);
    expect(fixture.store.rooms.get(fixture.code)?.players.map((player) => player.id)).toEqual([A, B, C]);
  });

  it('lets a lobby join continue after assigning a replacement for an expired host', async () => {
    const fixture = await createAndJoin();
    fixture.now.value += 91_000;

    const joined = await fixture.service.execute(D, command('room:join', 'join-d001', fixture.code, { name: 'Dedi', character: 3 }));

    expect(joined).toMatchObject({ ok: true, room: { hostId: B, myPlayerId: D, status: 'lobby' } });
    expect(fixture.store.rooms.get(fixture.code)?.players.map((player) => player.id)).toEqual([B, C, D]);
  });

  it.each(['lobby', 'playing'] as const)('transfers a %s room atomically when its host leaves', async (status) => {
    const fixture = await createAndJoin();
    if (status === 'playing') await readyAndStart(fixture);
    const response = await fixture.service.execute(A, command('room:leave', 'host-leave1', fixture.code));
    expect(response).toEqual({ ok: true });
    expect(fixture.store.rooms.get(fixture.code)).toMatchObject({ status, hostId: B });
    expect(fixture.store.rooms.get(fixture.code)?.players.map((player) => player.id)).toEqual([B, C]);
    expect(fixture.store.memberships.has(A)).toBe(false);
    expect(fixture.store.projections.has(A)).toBe(false);
    if (status === 'playing') {
      expect(fixture.store.rooms.get(fixture.code)?.game?.players.find((player) => player.id === A)?.status).toBe('bankrupt');
    }
    expect((await fixture.service.execute(B, command('room:heartbeat', 'new-host-heart', fixture.code))).room?.hostId).toBe(B);
  });

  it('finishes a two-human match before handing rematch control to the winner', async () => {
    const store = new MemoryStore();
    const now = { value: 1_000_000 };
    const service = createCloudService(store, { now: () => now.value, rng: () => 0, makeCode: () => 'ABC234' });
    await service.execute(A, command('room:create', 'winner-create', undefined, { name: 'Ani', character: 0 }));
    await service.execute(B, command('room:join', 'winner-joinb', 'ABC234', { name: 'Budi', character: 1 }));
    for (const actor of [A, B]) await service.execute(actor, command('room:ready', `winner-ready-${actor}`, 'ABC234', { ready: true }));
    await service.execute(A, command('room:start', 'winner-start', 'ABC234', {}));

    expect(await service.execute(A, command('room:leave', 'winner-leave', 'ABC234'))).toEqual({ ok: true });
    expect(store.rooms.get('ABC234')).toMatchObject({ hostId: B, status: 'finished', game: { winnerId: B } });
    expect((await service.execute(B, command('room:rematch', 'winner-rematch', 'ABC234'))).room).toMatchObject({ hostId: B, status: 'lobby' });
  });

  it('keeps a bot turn scheduled when the host leaves a human-versus-bot match', async () => {
    const store = new MemoryStore();
    const now = { value: 1_000_000 };
    const service = createCloudService(store, { now: () => now.value, rng: () => 0, makeCode: () => 'ABC234' });
    const created = await service.execute(A, command('room:create', 'bot-host-create', undefined, { name: 'Ani', character: 0, bots: 1 }));
    await service.execute(B, command('room:join', 'bot-host-joinb', 'ABC234', { name: 'Budi', character: 2 }));
    for (const actor of [A, B]) await service.execute(actor, command('room:ready', `bot-host-ready-${actor}`, 'ABC234', { ready: true }));
    const botId = created.room!.players.find((player) => player.isBot)!.id;
    await service.execute(A, command('room:start', 'bot-host-start', 'ABC234', { firstPlayerId: botId }));

    await service.execute(A, command('room:leave', 'bot-host-leave', 'ABC234'));
    expect(store.rooms.get('ABC234')).toMatchObject({ hostId: B, status: 'playing', nextBotActionAt: now.value + 900 });
    expect(store.rooms.get('ABC234')?.game?.decision.playerId).toBe(botId);
  });

  it('gives the successor every host control and denies the departed host', async () => {
    const fixture = await createAndJoin();
    await fixture.service.execute(A, command('room:leave', 'control-leave-a', fixture.code));

    expect((await fixture.service.execute(A, command('room:add-bot', 'control-old-add', fixture.code))).ok).toBe(false);
    const added = await fixture.service.execute(B, command('room:add-bot', 'control-new-add', fixture.code));
    expect(added).toMatchObject({ ok: true, room: { hostId: B } });
    for (const actor of [B, C]) await fixture.service.execute(actor, command('room:ready', `control-ready-${actor}`, fixture.code, { ready: true }));
    expect((await fixture.service.execute(B, command('room:start', 'control-start-b', fixture.code, {}))).room?.status).toBe('playing');
    expect(await fixture.service.execute(B, command('room:abandon', 'control-abandon-b', fixture.code))).toEqual({
      ok: true,
      closed: { code: fixture.code, reason: 'host_closed' },
    });
  });

  it('preserves an out-of-turn decision when the host resigns', async () => {
    const fixture = await createAndJoin();
    for (const actor of [A, B, C]) await fixture.service.execute(actor, command('room:ready', `other-ready-${actor}`, fixture.code, { ready: true }));
    await fixture.service.execute(A, command('room:start', 'other-start-a', fixture.code, { firstPlayerId: B }));

    await fixture.service.execute(A, command('room:leave', 'other-leave-a', fixture.code));
    expect(fixture.store.rooms.get(fixture.code)).toMatchObject({
      hostId: B,
      status: 'playing',
      game: { decision: { playerId: B, kind: 'roll' } },
    });
  });

  it.each(['lapas', 'debt', 'card'] as const)('uses the engine resignation path for a host leaving during %s flow', async (flow) => {
    const fixture = await createAndJoin();
    await readyAndStart(fixture);
    const game = fixture.store.rooms.get(fixture.code)!.game!;
    if (flow === 'lapas') {
      game.players[0].jailed = true;
      game.jailQuiz = { id: 'quit-quiz', playerId: A, questionId: 'hist_proklamasi', order: [0, 1, 2, 3], startedAt: fixture.now.value, expiresAt: fixture.now.value + 10_000 };
      game.decision = { playerId: A, kind: 'jail', title: '', description: '', options: [] };
    } else if (flow === 'debt') {
      game.players[0].cash = 250_000;
      game.debt = { playerId: A, creditorId: B, amount: 500_000, reason: 'Tagihan uji' };
      game.decision = { playerId: A, kind: 'liquidate', title: '', description: '', options: [] };
    } else {
      game.activeCardId = 'arisan';
      game.pendingContext = { type: 'target', cardId: 'arisan' };
      game.decision = { playerId: A, kind: 'target', title: '', description: '', options: [] };
    }

    expect(await fixture.service.execute(A, command('room:leave', `flow-leave-${flow}`, fixture.code))).toEqual({ ok: true });
    const saved = fixture.store.rooms.get(fixture.code)!;
    expect(saved).toMatchObject({ hostId: B, status: 'playing' });
    expect(saved.game?.players.find((player) => player.id === A)?.status).toBe('bankrupt');
    if (flow === 'lapas') expect(saved.game?.jailQuiz).toBeUndefined();
    if (flow === 'debt') expect(saved.game?.debt).toBeNull();
    if (flow === 'card') expect(saved.game).toMatchObject({ activeCardId: null, pendingContext: null });
  });

  it.each(['leave', 'timeout'] as const)('cleans up rather than promoting a bot when the last human exits by %s', async (mode) => {
    const store = new MemoryStore();
    const now = { value: 1_000_000 };
    const service = createCloudService(store, { now: () => now.value, rng: () => 0, makeCode: () => 'ABC234' });
    await service.execute(A, command('room:create', `cleanup-create-${mode}`, undefined, { name: 'Ani', character: 0, bots: 1 }));

    if (mode === 'leave') {
      expect(await service.execute(A, command('room:leave', 'cleanup-leave-a', 'ABC234'))).toEqual({ ok: true });
    } else {
      now.value += 91_000;
      expect(await service.execute(B, command('room:resume', 'cleanup-timeout-b', 'ABC234'))).toEqual({
        ok: true,
        closed: { code: 'ABC234', reason: 'host_timeout' },
      });
    }
    expect(store.rooms.get('ABC234')).toMatchObject({ status: 'abandoned', hostId: '', players: [], game: null });
    expect(store.memberships.size).toBe(0);
    expect(store.projections.size).toBe(0);
  });

  it('does not return a stale privileged room receipt after the former host leaves', async () => {
    const fixture = await createAndJoin();
    const started = await readyAndStart(fixture);
    await fixture.service.execute(A, command('room:leave', 'stale-host-leave', fixture.code));

    const stale = await fixture.service.execute(A, command('room:start', 'start-a1', fixture.code, {}));
    expect(stale.ok).toBe(false);
    expect(stale.room).toBeUndefined();
    expect(started.room?.hostId).toBe(A);
    expect(fixture.store.rooms.get(fixture.code)?.hostId).toBe(B);
  });

  it('reprojects an old receipt for a remaining member with the current host and roster', async () => {
    const fixture = await createAndJoin();
    const oldReady = command('room:ready', 'receipt-ready-b', fixture.code, { ready: true });
    expect((await fixture.service.execute(B, oldReady)).room?.hostId).toBe(A);
    await fixture.service.execute(A, command('room:leave', 'receipt-leave-a', fixture.code));

    const replayed = await fixture.service.execute(B, oldReady);
    expect(replayed).toMatchObject({ ok: true, room: { hostId: B, myPlayerId: B } });
    expect(replayed.room?.players.map((player) => player.id)).toEqual([B, C]);
  });

  it('serializes concurrent timeout handoffs and compare-and-swap retries', async () => {
    const fixture = await createAndJoin();
    fixture.now.value += 91_000;
    fixture.store.conflicts = 3;

    const results = await Promise.all([
      fixture.service.execute(B, command('room:heartbeat', 'timeout-race-b', fixture.code)),
      fixture.service.execute(C, command('room:heartbeat', 'timeout-race-c', fixture.code)),
    ]);

    expect(results.every((result) => result.ok)).toBe(true);
    expect(fixture.store.rooms.get(fixture.code)?.hostId).toBe(B);
    expect(fixture.store.rooms.get(fixture.code)?.players.map((player) => player.id)).toEqual([B, C]);
  });

  it('deduplicates concurrent explicit host-leave retries after compare-and-swap conflicts', async () => {
    const fixture = await createAndJoin();
    fixture.store.conflicts = 2;
    const leave = command('room:leave', 'concurrent-leave-a', fixture.code);

    expect(await Promise.all([fixture.service.execute(A, leave), fixture.service.execute(A, leave)]))
      .toEqual([{ ok: true }, { ok: true }]);
    expect(fixture.store.rooms.get(fixture.code)?.hostId).toBe(B);
    expect(fixture.store.rooms.get(fixture.code)?.players.map((player) => player.id)).toEqual([B, C]);
  });

  it('reports expiry when a stale room is resumed and frees every seat', async () => {
    const fixture = await createAndJoin();
    fixture.now.value += 24 * 60 * 60 * 1000 + 1;
    expect(await fixture.service.execute(B, command('room:resume', 'stale-room1', fixture.code))).toEqual({ ok: true, closed: { code: fixture.code, reason: 'expired' } });
    expect(fixture.store.memberships.size).toBe(0);
    expect(fixture.store.projections.size).toBe(0);
  });

  it('releases an expired seat before recreating with a maximum-length request ID', async () => {
    const fixture = await createAndJoin();
    fixture.now.value += 24 * 60 * 60 * 1000 + 1;
    const service = createCloudService(fixture.store, { now: () => fixture.now.value, makeCode: () => 'DEF567' });

    const response = await service.execute(A, command('room:create', `r${'x'.repeat(99)}`, undefined, { name: 'Ani', character: 0 }));

    expect(response).toMatchObject({ ok: true, room: { code: 'DEF567' } });
    expect(fixture.store.memberships.get(A)).toBe('DEF567');
  });

  it('abandons a room without returning or retaining player projections', async () => {
    const fixture = await createAndJoin();
    const response = await fixture.service.execute(A, command('room:abandon', 'abandon1', fixture.code));
    expect(response).toEqual({ ok: true, closed: { code: fixture.code, reason: 'host_closed' } });
    expect(fixture.store.rooms.get(fixture.code)).toMatchObject({ status: 'abandoned', players: [] });
    expect(fixture.store.projections.size).toBe(0);
    expect(fixture.store.memberships.size).toBe(0);
  });
});
