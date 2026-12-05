import { afterEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { io as connect, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, RoomView, ServerResponse, ServerToClientEvents, Session } from '../../packages/protocol/src';
import { createGameServer, type GameServer } from '../../apps/server/src/server';
import { applyGameAction, createGame } from '../../packages/game/src/index';
import type { RoomRecord, RoomStore } from '../../apps/server/src/persistence';

type TestSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

class MemoryStore implements RoomStore {
  records = new Map<string, RoomRecord>();
  failNextSave = false;
  failNextDelete = false;
  private savePause: { started: () => void; released: Promise<void> } | null = null;

  pauseNextSave() {
    let markStarted!: () => void;
    let release!: () => void;
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
    const released = new Promise<void>((resolve) => { release = resolve; });
    this.savePause = { started: markStarted, released };
    return { started, release };
  }

  async loadAll() { return [...this.records.values()].map((room) => structuredClone(room)); }
  async save(room: RoomRecord) {
    const pause = this.savePause;
    if (pause) {
      this.savePause = null;
      pause.started();
      await pause.released;
    }
    if (this.failNextSave) { this.failNextSave = false; throw new Error('test persistence failure'); }
    this.records.set(room.code, structuredClone(room));
  }
  async delete(code: string) {
    if (this.failNextDelete) { this.failNextDelete = false; throw new Error('test persistence failure'); }
    this.records.delete(code);
  }
  async close() {}
}

const servers: GameServer[] = [];
const sockets: TestSocket[] = [];

async function start(store = new MemoryStore(), hostGraceMs?: number, botDelayMs?: number) {
  const server = await createGameServer({ store, staticDir: false, rng: () => 0.25, hostGraceMs, botDelayMs });
  const port = await server.listen(0);
  servers.push(server);
  return { server, store, url: `http://127.0.0.1:${port}` };
}

async function socket(url: string) {
  const client = connect(url, { transports: ['websocket'], forceNew: true, reconnection: false });
  sockets.push(client);
  await new Promise<void>((resolve, reject) => {
    client.once('connect', resolve);
    client.once('connect_error', reject);
  });
  return client;
}

function emitAck<E extends keyof ClientToServerEvents>(client: TestSocket, event: E, ...args: Parameters<ClientToServerEvents[E]> extends [...infer D, unknown] ? D : never) {
  return new Promise<ServerResponse>((resolve) => {
    (client.emit as (...values: unknown[]) => void)(event, ...args, resolve);
  });
}
const responseCode = (response: ServerResponse) => (response as ServerResponse & { code?: string }).code;

async function createRoom(client: TestSocket, name = 'Host', character = 0) {
  const response = await emitAck(client, 'room:create', { name, character });
  expect(response.ok).toBe(true);
  return response as ServerResponse & { session: Session };
}

afterEach(async () => {
  for (const client of sockets.splice(0)) client.disconnect();
  for (const server of servers.splice(0)) await server.close();
});

describe('private room server', () => {
  it('expires a saved timed jail quiz without a browser click and preserves the deadline on resume', async () => {
    const store = new MemoryStore();
    const token = 'timed-jail-opaque-token-123456';
    const players = [{ id: 'a', name: 'Ani', character: 0 }, { id: 'b', name: 'Budi', character: 1 }, { id: 'c', name: 'Citra', character: 2 }];
    let game = createGame(players, () => .4);
    game.players[0].jailed = true;
    game.players[0].position = 10;
    game.decision = { playerId: 'a', kind: 'jail', title: '', description: '', options: [{ id: 'start', label: '', action: { type: 'jail_quiz_start' } }] };
    const clock = { value: 1_800_000_000_000 };
    const deadline = clock.value + 350;
    game = applyGameAction(game, 'a', { type: 'jail_quiz_start' }, () => 0, deadline - 10_000);
    const timestamp = new Date(clock.value).toISOString();
    store.records.set('ABC234', {
      code: 'ABC234', hostId: 'a', status: 'playing', game, requests: {}, createdAt: timestamp, updatedAt: timestamp,
      players: players.map(player => ({ ...player, ready: false, connected: false, tokenHash: createHash('sha256').update(token).digest('hex') })),
    });
    const server = await createGameServer({ store, staticDir: false, rng: () => .25, now: () => new Date(clock.value) });
    servers.push(server);
    const port = await server.listen(0);
    expect(store.records.get('ABC234')!.game!.jailQuiz?.expiresAt).toBe(deadline);
    const client = await socket(`http://127.0.0.1:${port}`);
    const resumed = await emitAck(client, 'room:resume', { code: 'ABC234', playerId: 'a', token });
    expect(resumed.room?.game?.jailQuiz?.expiresAt).toBe(deadline);
    clock.value = deadline;
    await expect.poll(() => store.records.get('ABC234')!.game!.jailQuiz, { timeout: 2000 }).toBeUndefined();
    const expired = store.records.get('ABC234')!.game!;
    expect(expired.version).toBe(game.version + 1);
    expect(expired.players[0].jailAttempts).toBe(1);
    expect(expired.jailQuizResult).toMatchObject({ outcome: 'timeout', attemptsUsed: 1 });
    expect(expired.decision.kind).toBe('jail');
  });

  it('automatically consumes saved skipped turns once before exposing a restarted room', async () => {
    const store = new MemoryStore();
    const token = 'skipped-resume-opaque-token-123456';
    const players = [
      { id: 'a', name: 'Ani', character: 0 },
      { id: 'b', name: 'Budi', character: 1 },
      { id: 'c', name: 'Citra', character: 2 },
    ];
    const game = createGame(players, () => 0);
    game.version = 7;
    game.players.forEach(player => { player.skipTurns = 1; });
    game.players[2].position = -1;
    game.players[2].bekasiReturn = 12;
    game.decision = { playerId: 'a', kind: 'end', title: '', description: '', options: [{ id: 'skip', label: '', action: { type: 'skip_turn' } }] };
    const timestamp = new Date().toISOString();
    store.records.set('ABC234', {
      code: 'ABC234', hostId: 'a', status: 'playing', game, requests: {}, createdAt: timestamp, updatedAt: timestamp,
      players: players.map(player => ({ ...player, ready: false, connected: false, tokenHash: createHash('sha256').update(token).digest('hex') })),
    });
    const first = await start(store);
    expect(store.records.get('ABC234')!.game).toMatchObject({ version: 8, turn: 4, round: 2, turnIndex: 0 });
    const client = await socket(first.url);
    const response = await emitAck(client, 'room:resume', { code: 'ABC234', playerId: 'a', token });
    expect(response.room?.game).toMatchObject({ version: 8, turn: 4, decision: { playerId: 'a', kind: 'roll' } });
    expect(response.room?.game?.players.map(player => player.skipTurns)).toEqual([0, 0, 0]);
    expect(response.room?.game?.players[2]).toMatchObject({ position: 12, bekasiReturn: null });
    expect((await emitAck(client, 'room:resume', { code: 'ABC234', playerId: 'a', token })).room?.game?.turn).toBe(4);
  });

  it('durably recovers a saved end checkpoint before exposing resumed turns', async () => {
    const store = new MemoryStore();
    const token = 'legacy-resume-opaque-token-123456';
    const players = [
      { id: 'a', name: 'Ani', character: 0 },
      { id: 'b', name: 'Budi', character: 1 },
      { id: 'c', name: 'Citra', character: 2 },
    ];
    const game = createGame(players, () => 0);
    game.version = 7;
    game.players[0].hand = ['doa-orang-tua'];
    game.decision = { playerId: 'a', kind: 'end', title: '', description: '', options: [{ id: 'end', label: '', action: { type: 'end_turn' } }] };
    const timestamp = new Date().toISOString();
    store.records.set('ABC234', {
      code: 'ABC234', hostId: 'a', status: 'playing', game, requests: {}, createdAt: timestamp, updatedAt: timestamp,
      players: players.map((player) => ({ ...player, ready: false, connected: false, tokenHash: createHash('sha256').update(token).digest('hex') })),
    });
    const first = await start(store);
    expect(store.records.get('ABC234')!.game).toMatchObject({ version: 8, turn: 2, turnIndex: 1 });
    const host = await socket(first.url);
    const nextPlayer = await socket(first.url);
    const hostSession = { code: 'ABC234', playerId: 'a', token };
    const nextSession = { code: 'ABC234', playerId: 'b', token };
    const resumedHost = await emitAck(host, 'room:resume', hostSession);
    const resumedNext = await emitAck(nextPlayer, 'room:resume', nextSession);
    expect(resumedHost.room?.game?.ownHand).toEqual(['doa-orang-tua']);
    expect(resumedHost.room?.game?.decision.options).toEqual([]);
    expect(resumedNext.room?.game?.decision.options.map((option) => option.action.type)).toEqual(['roll']);
    expect(JSON.stringify(resumedNext.room)).not.toContain('doa-orang-tua');
    expect(resumedNext.room?.game).not.toHaveProperty('decks');
    const stale = await emitAck(host, 'game:action', { requestId: 'legacy-stale-end', version: 7, action: { type: 'end_turn' } });
    expect(stale.ok).toBe(false);
    expect(stale.room?.game?.version).toBe(8);
    expect((await emitAck(nextPlayer, 'game:action', { requestId: 'legacy-new-end', version: 8, action: { type: 'end_turn' } })).ok).toBe(false);
    expect((await emitAck(host, 'room:resume', hostSession)).room?.game?.turn).toBe(2);

    await first.server.close();
    servers.splice(servers.indexOf(first.server), 1);
    const second = await start(store);
    const client = await socket(second.url);
    const resumedAgain = await emitAck(client, 'room:resume', hostSession);
    expect(resumedAgain.room?.game).toMatchObject({ version: 8, turn: 2, turnIndex: 1 });
  });

  it('cleans up a bot-only remainder when its last human leaves', async () => {
    const { url, store } = await start(new MemoryStore(), undefined, 30);
    const host = await socket(url);
    const created = await emitAck(host, 'room:create', { name: 'Host', character: 0, bots: 2 });
    expect(created.ok).toBe(true);
    expect(created.room?.players.filter((p) => p.isBot)).toHaveLength(2);
    expect(created.room?.players.filter((p) => p.isBot).every((p) => p.ready && p.connected)).toBe(true);
    const bot = created.room!.players[1];
    expect(store.records.get(created.room!.code)?.players[1].tokenHash).toBe('');
    expect((await emitAck(host, 'room:ready', { ready: true })).ok).toBe(true);
    const moved = new Promise<RoomView>((resolve) => {
      host.on('room:state', (room) => { if ((room.game?.version ?? 0) >= 1) resolve(room); });
    });
    expect((await emitAck(host, 'room:start', { firstPlayerId: bot.id })).ok).toBe(true);
    expect((await moved).game?.version).toBeGreaterThanOrEqual(1);
    expect(await emitAck(host, 'room:leave')).toEqual({ ok: true });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(store.records.has(created.room!.code)).toBe(false);
  });

  it('allows only the lobby host to manage computer seats alongside a friend', async () => {
    const { url } = await start();
    const [host, friend] = await Promise.all([socket(url), socket(url)]);
    const created = await createRoom(host);
    await emitAck(friend, 'room:join', { code: created.room!.code, name: 'Friend', character: 1 });
    expect((await emitAck(friend, 'room:add-bot', {})).ok).toBe(false);
    const added = await emitAck(host, 'room:add-bot', {});
    expect(added.ok).toBe(true);
    const bot = added.room!.players.find((p) => p.isBot)!;
    expect((await emitAck(friend, 'room:remove-bot', { playerId: bot.id })).ok).toBe(false);
    expect((await emitAck(host, 'room:remove-bot', { playerId: created.room!.hostId })).ok).toBe(false);
    expect((await emitAck(host, 'room:remove-bot', { playerId: bot.id })).room?.players).toHaveLength(2);
  });

  it('resumes computer turns after restart without giving a computer a reconnect token', async () => {
    const { server, store, url } = await start(new MemoryStore(), undefined, 30);
    const host = await socket(url);
    const created = await emitAck(host, 'room:create', { name: 'Host', character: 0, bots: 2 });
    const bot = created.room!.players[1];
    await emitAck(host, 'room:ready', { ready: true });
    await emitAck(host, 'room:start', { firstPlayerId: bot.id });
    await server.close();
    servers.splice(servers.indexOf(server), 1);
    const version = store.records.get(created.room!.code)!.game!.version;
    const restarted = await start(store, undefined, 30);
    const client = await socket(restarted.url);
    expect((await emitAck(client, 'room:resume', { ...created.session!, playerId: bot.id })).code).toBe('INVALID_SESSION');
    const progressed = new Promise<RoomView>((resolve) => { client.on('room:state', (room) => { if ((room.game?.version ?? 0) > version) resolve(room); }); });
    const resumed = await emitAck(client, 'room:resume', created.session!);
    expect(resumed.ok).toBe(true);
    expect(resumed.room?.players.filter((p) => p.isBot).every((p) => p.connected)).toBe(true);
    expect((await progressed).game!.version).toBeGreaterThan(version);
  });

  it('does not let connected computers keep a match alive after its host disconnects', async () => {
    const { store, url } = await start(new MemoryStore(), 60, 20);
    const host = await socket(url);
    const created = await emitAck(host, 'room:create', { name: 'Host', character: 0, bots: 2 });
    await emitAck(host, 'room:ready', { ready: true });
    await emitAck(host, 'room:start', { firstPlayerId: created.room!.players[1].id });
    host.disconnect();
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(store.records.get(created.room!.code)?.game?.version).toBe(0);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(store.records.has(created.room!.code)).toBe(false);
  });

  it('keeps a pending computer turn moving after a human host hands off the match', async () => {
    const { url } = await start(new MemoryStore(), undefined, 80);
    const [host, friend] = await Promise.all([socket(url), socket(url)]);
    const created = await emitAck(host, 'room:create', { name: 'Host', character: 0, bots: 1 });
    const joined = await emitAck(friend, 'room:join', { code: created.room!.code, name: 'Friend', character: 2 });
    for (const client of [host, friend]) await emitAck(client, 'room:ready', { ready: true });
    const bot = created.room!.players.find((player) => player.isBot)!;
    await emitAck(host, 'room:start', { firstPlayerId: bot.id });
    const progressed = new Promise<RoomView>((resolve) => friend.on('room:state', (room) => {
      if (room.hostId === joined.session!.playerId && (room.game?.version ?? 0) >= 2) resolve(room);
    }));
    expect(await emitAck(host, 'room:leave')).toEqual({ ok: true });
    expect((await progressed).status).toBe('playing');
  });

  it('creates, fills, readies, and starts a synchronized room', async () => {
    const { url } = await start();
    const clients = await Promise.all([socket(url), socket(url), socket(url), socket(url), socket(url), socket(url)]);
    const created = await createRoom(clients[0]);
    const code = created.session.code;
    const sessions = [created.session];
    for (let index = 1; index < 5; index += 1) {
      const joined = await emitAck(clients[index], 'room:join', { code, name: `Player ${index}`, character: index });
      expect(joined.ok).toBe(true);
      sessions.push(joined.session!);
    }
    const full = await emitAck(clients[5], 'room:join', { code, name: 'Sixth', character: 0 });
    expect(full).toMatchObject({ ok: false, error: 'Ruang sudah penuh.' });

    for (let index = 0; index < 5; index += 1) {
      expect((await emitAck(clients[index], 'room:ready', { ready: true })).ok).toBe(true);
    }
    const started = await emitAck(clients[0], 'room:start', { firstPlayerId: sessions[0].playerId });
    expect(started.room?.status).toBe('playing');
    expect(started.room?.game?.players).toHaveLength(5);
    expect(JSON.stringify(started.room)).not.toContain('tokenHash');
    expect(started.room?.game).not.toHaveProperty('decks');
    expect(started.room?.game?.players[0]).not.toHaveProperty('hand');
    expect(started.room?.game).toHaveProperty('ownHand');
    for (let index = 1; index < 5; index += 1) {
      const resumed = await emitAck(clients[index], 'room:resume', sessions[index]);
      expect(resumed.room?.game?.version).toBe(started.room?.game?.version);
    }
  });

  it('rejects out-of-turn and stale commands and deduplicates a committed request', async () => {
    const { url } = await start();
    const clients = await Promise.all([socket(url), socket(url), socket(url)]);
    const created = await createRoom(clients[0]);
    const joins = await Promise.all([
      emitAck(clients[1], 'room:join', { code: created.session.code, name: 'B', character: 1 }),
      emitAck(clients[2], 'room:join', { code: created.session.code, name: 'C', character: 2 }),
    ]);
    for (const client of clients) await emitAck(client, 'room:ready', { ready: true });
    const started = await emitAck(clients[0], 'room:start', { firstPlayerId: created.session.playerId });
    const view = started.room!.game!;
    const action = view.decision.options[0].action;

    const wrong = await emitAck(clients[1], 'game:action', { requestId: 'wrong-turn-0001', version: view.version, action });
    expect(wrong.ok).toBe(false);
    expect(wrong.room?.game?.version).toBe(view.version);

    const command = { requestId: 'dedupe-request-0001', version: view.version, action };
    const accepted = await emitAck(clients[0], 'game:action', command);
    expect(accepted.ok).toBe(true);
    const duplicate = await emitAck(clients[0], 'game:action', command);
    expect(duplicate.ok).toBe(true);
    expect(duplicate.room?.game?.version).toBe(accepted.room?.game?.version);

    const stale = await emitAck(clients[0], 'game:action', { requestId: 'stale-request-0001', version: view.version, action });
    expect(stale.ok).toBe(false);
    expect(stale.error).toContain('Versi permainan kedaluwarsa');
    const reused = await emitAck(clients[0], 'game:action', { ...command, action: { ...action, value: 6 } });
    expect(reused).toMatchObject({ ok: false, error: 'ID permintaan sudah dipakai untuk perintah lain.' });
    expect(reused.room?.game).not.toHaveProperty('decks');
    expect(joins.every((join) => join.ok)).toBe(true);
  });

  it('resumes after restart only with the opaque credential', async () => {
    const store = new MemoryStore();
    const first = await start(store);
    const original = await socket(first.url);
    const created = await createRoom(original);
    original.disconnect();
    await first.server.close();
    servers.splice(servers.indexOf(first.server), 1);

    const second = await start(store);
    const resumedSocket = await socket(second.url);
    const corrupt = await emitAck(resumedSocket, 'room:resume', { ...created.session, token: `${created.session.token}x` });
    expect(corrupt).toMatchObject({ ok: false, error: 'Kredensial untuk kembali ke ruang ini tidak valid.' });
    expect(responseCode(corrupt)).toBe('INVALID_SESSION');
    const resumed = await emitAck(resumedSocket, 'room:resume', created.session);
    expect(resumed.ok).toBe(true);
    expect(resumed.room?.players[0].connected).toBe(true);
  });

  it('gives a resumed seat to the latest authenticated socket', async () => {
    const { url } = await start();
    const original = await socket(url);
    const replacement = await socket(url);
    const created = await createRoom(original);
    const displaced = new Promise<string>((resolve) => original.once('room:error', resolve));
    const resumed = await emitAck(replacement, 'room:resume', created.session);
    expect(resumed.ok).toBe(true);
    expect(await displaced).toContain('tab lain');
    await new Promise<void>((resolve) => original.connected ? original.once('disconnect', () => resolve()) : resolve());
    expect(original.connected).toBe(false);
  });

  it('keeps a resume credential after transient storage failure', async () => {
    const { url, store } = await start();
    const original = await socket(url);
    const replacement = await socket(url);
    const created = await createRoom(original);
    store.failNextSave = true;
    const failed = await emitAck(replacement, 'room:resume', created.session);
    expect(failed).toMatchObject({ ok: false, error: 'Perubahan gagal disimpan. Coba lagi.' });
    expect(responseCode(failed)).toBe('RETRYABLE');
    expect(original.connected).toBe(true);
    const retried = await emitAck(replacement, 'room:resume', created.session);
    expect(retried.ok).toBe(true);
  });

  it('admits one seat when one socket races create or join requests', async () => {
    const { url, store } = await start();
    const creating = await socket(url);
    const createResults = await Promise.all([
      emitAck(creating, 'room:create', { name: 'Satu', character: 0 }),
      emitAck(creating, 'room:create', { name: 'Dua', character: 1 }),
    ]);
    expect(createResults.filter((result) => result.ok)).toHaveLength(1);
    expect(createResults.find((result) => !result.ok)?.error).toBe('Koneksi ini sudah mengendalikan satu kursi.');
    expect(store.records.size).toBe(1);

    const hosts = await Promise.all([socket(url), socket(url)]);
    const first = await createRoom(hosts[0], 'Host A', 0);
    const second = await createRoom(hosts[1], 'Host B', 0);
    const joining = await socket(url);
    const joinResults = await Promise.all([
      emitAck(joining, 'room:join', { code: first.session.code, name: 'Tamu', character: 1 }),
      emitAck(joining, 'room:join', { code: second.session.code, name: 'Tamu', character: 1 }),
    ]);
    expect(joinResults.filter((result) => result.ok)).toHaveLength(1);
    expect(joinResults.find((result) => !result.ok)?.error).toBe('Koneksi ini sudah mengendalikan satu kursi.');
    const joinedSeats = [first.session.code, second.session.code]
      .map((code) => store.records.get(code)!.players.length - 1)
      .reduce((sum, count) => sum + count, 0);
    expect(joinedSeats).toBe(1);
  });

  it('transfers a lobby to the first connected human and lets the new host configure bots', async () => {
    const { url, store } = await start();
    const host = await socket(url);
    const guests = await Promise.all([socket(url), socket(url)]);
    const created = await createRoom(host);
    const joinedB = await emitAck(guests[0], 'room:join', { code: created.session.code, name: 'B', character: 1 });
    await emitAck(guests[1], 'room:join', { code: created.session.code, name: 'C', character: 2 });
    const handedOff = new Promise<RoomView>((resolve) => guests[0].on('room:state', (room) => {
      if (room.hostId === joinedB.session!.playerId && room.players.length === 2) resolve(room);
    }));
    expect(await emitAck(host, 'room:leave')).toEqual({ ok: true });
    expect((await handedOff).status).toBe('lobby');
    expect(store.records.get(created.session.code)?.hostId).toBe(joinedB.session!.playerId);
    expect((await emitAck(guests[0], 'room:add-bot', {})).room?.players.filter((player) => player.isBot)).toHaveLength(1);
    expect((await emitAck(host, 'room:resume', created.session)).code).toBe('INVALID_SESSION');
  });

  it('resigns a current host, finishes a two-human match, and lets the successor rematch', async () => {
    const { url, store } = await start();
    const [host, guest] = await Promise.all([socket(url), socket(url)]);
    const created = await createRoom(host);
    const joined = await emitAck(guest, 'room:join', { code: created.session.code, name: 'Guest', character: 1 });
    for (const client of [host, guest]) await emitAck(client, 'room:ready', { ready: true });
    const started = await emitAck(host, 'room:start', { firstPlayerId: created.session.playerId });
    const finished = new Promise<RoomView>((resolve) => guest.on('room:state', (room) => {
      if (room.status === 'finished' && room.hostId === joined.session!.playerId) resolve(room);
    }));
    expect(await emitAck(host, 'room:leave')).toEqual({ ok: true });
    const room = await finished;
    expect(room.game).toMatchObject({ version: started.room!.game!.version + 1, winnerId: joined.session!.playerId });
    expect(room.players.map((player) => player.id)).toEqual([joined.session!.playerId]);
    expect(store.records.get(created.session.code)?.game?.winnerId).toBe(joined.session!.playerId);
    expect((await emitAck(guest, 'room:rematch')).room).toMatchObject({ status: 'lobby', game: null, hostId: joined.session!.playerId });
  });

  it('resigns an out-of-turn host without blocking the pending player in a three-human match', async () => {
    const { url } = await start();
    const clients = await Promise.all([socket(url), socket(url), socket(url)]);
    const created = await createRoom(clients[0]);
    const joinedB = await emitAck(clients[1], 'room:join', { code: created.session.code, name: 'B', character: 1 });
    await emitAck(clients[2], 'room:join', { code: created.session.code, name: 'C', character: 2 });
    for (const client of clients) await emitAck(client, 'room:ready', { ready: true });
    const started = await emitAck(clients[0], 'room:start', { firstPlayerId: joinedB.session!.playerId });
    const continued = new Promise<RoomView>((resolve) => clients[1].on('room:state', (room) => {
      if (room.hostId === joinedB.session!.playerId && room.players.length === 2) resolve(room);
    }));
    expect(await emitAck(clients[0], 'room:leave')).toEqual({ ok: true });
    const room = await continued;
    expect(room.status).toBe('playing');
    expect(room.game).toMatchObject({ version: started.room!.game!.version + 1, decision: { playerId: joinedB.session!.playerId } });
    expect((await emitAck(clients[1], 'game:action', {
      requestId: 'after-host-left', version: room.game!.version, action: room.game!.decision.options[0].action,
    })).ok).toBe(true);
  });

  it('preserves a bankrupt host when a different human leaves the match', async () => {
    const { url, store } = await start();
    const clients = await Promise.all([socket(url), socket(url), socket(url)]);
    const created = await createRoom(clients[0]);
    const joinedB = await emitAck(clients[1], 'room:join', { code: created.session.code, name: 'B', character: 1 });
    const joinedC = await emitAck(clients[2], 'room:join', { code: created.session.code, name: 'C', character: 2 });
    for (const client of clients) await emitAck(client, 'room:ready', { ready: true });
    const started = await emitAck(clients[0], 'room:start', { firstPlayerId: joinedC.session!.playerId });
    const resigned = await emitAck(clients[0], 'game:action', {
      requestId: 'host-resigns-but-stays', version: started.room!.game!.version, action: { type: 'resign' },
    });
    expect(resigned.room?.game?.players.find((player) => player.id === created.session.playerId)?.status).toBe('bankrupt');
    expect(await emitAck(clients[1], 'room:leave')).toEqual({ ok: true });
    expect(store.records.get(created.session.code)).toMatchObject({
      hostId: created.session.playerId,
      players: [{ id: created.session.playerId }, { id: joinedC.session!.playerId }],
    });
    expect(store.records.get(created.session.code)?.players.some((player) => player.id === joinedB.session!.playerId)).toBe(false);
  });

  it('hands off after the disconnected host grace period instead of closing the room', async () => {
    const { url, store } = await start(new MemoryStore(), 60);
    const host = await socket(url);
    const guest = await socket(url);
    const created = await createRoom(host);
    const joined = await emitAck(guest, 'room:join', { code: created.session.code, name: 'Guest', character: 1 });
    const disconnected = new Promise<RoomView>((resolve) => guest.on('room:state', (room: RoomView) => {
      if (room.players.find((player) => player.id === created.session.playerId)?.connected === false) resolve(room);
    }));
    const handedOff = new Promise<RoomView>((resolve) => guest.on('room:state', (room: RoomView) => {
      if (room.hostId === joined.session!.playerId && room.players.length === 1) resolve(room);
    }));
    host.disconnect();
    expect((await disconnected).hostId).toBe(created.session.playerId);
    expect(store.records.has(created.session.code)).toBe(true);
    expect((await handedOff).hostId).toBe(joined.session!.playerId);
    expect(store.records.get(created.session.code)?.players).toHaveLength(1);
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(store.records.get(created.session.code)?.hostId).toBe(joined.session!.playerId);
    expect((await emitAck(guest, 'room:add-bot', {})).ok).toBe(true);
  });

  it('retries a timed-out host handoff after a transient save failure', async () => {
    const { url, store } = await start(new MemoryStore(), 80);
    const [host, guest] = await Promise.all([socket(url), socket(url)]);
    const created = await createRoom(host);
    const joined = await emitAck(guest, 'room:join', { code: created.session.code, name: 'Guest', character: 1 });
    const disconnected = new Promise<void>((resolve) => guest.on('room:state', (room: RoomView) => {
      if (room.players.find((player) => player.id === created.session.playerId)?.connected === false) resolve();
    }));
    const handedOff = new Promise<RoomView>((resolve) => guest.on('room:state', (room: RoomView) => {
      if (room.hostId === joined.session!.playerId) resolve(room);
    }));
    host.disconnect();
    await disconnected;
    store.failNextSave = true;
    await new Promise((resolve) => setTimeout(resolve, 105));
    expect(store.records.get(created.session.code)).toMatchObject({ hostId: created.session.playerId, players: [{ id: created.session.playerId }, { id: joined.session!.playerId }] });
    expect((await handedOff).players).toHaveLength(1);
    expect(store.records.get(created.session.code)?.hostId).toBe(joined.session!.playerId);
  });

  it('keeps the committed room unchanged when a host handoff save fails, then retries cleanly', async () => {
    const { url, store } = await start();
    const host = await socket(url);
    const guest = await socket(url);
    const created = await createRoom(host);
    await emitAck(guest, 'room:join', { code: created.session.code, name: 'Guest', character: 1 });
    const closures: unknown[] = [];
    guest.on('room:closed', (closed) => { closures.push(closed); });
    store.failNextSave = true;
    expect(await emitAck(host, 'room:leave')).toMatchObject({ ok: false, code: 'RETRYABLE' });
    expect(store.records.get(created.session.code)?.players).toHaveLength(2);
    expect((await emitAck(guest, 'room:ready', { ready: true })).ok).toBe(true);
    expect(closures).toHaveLength(0);
    expect(await emitAck(host, 'room:leave')).toEqual({ ok: true });
    expect(store.records.get(created.session.code)?.players).toHaveLength(1);
  });

  it('keeps intentional host abandonment destructive and retryable after a delete failure', async () => {
    const { url, store } = await start();
    const host = await socket(url);
    const guest = await socket(url);
    const created = await createRoom(host);
    await emitAck(guest, 'room:join', { code: created.session.code, name: 'Guest', character: 1 });
    store.failNextDelete = true;
    expect(await emitAck(host, 'room:abandon')).toMatchObject({ ok: false, code: 'RETRYABLE' });
    expect(store.records.get(created.session.code)?.players).toHaveLength(2);
    const closed = new Promise<unknown>((resolve) => guest.once('room:closed', resolve));
    expect(await emitAck(host, 'room:abandon')).toEqual({ ok: true, closed: { code: created.session.code, reason: 'host_closed' } });
    expect(await closed).toEqual({ code: created.session.code, reason: 'host_closed' });
    expect(store.records.has(created.session.code)).toBe(false);
  });

  it('cancels host expiry on resume and ignores disconnects from a replaced socket', async () => {
    const { url, store } = await start(new MemoryStore(), 80);
    const host = await socket(url);
    const guest = await socket(url);
    const created = await createRoom(host);
    await emitAck(guest, 'room:join', { code: created.session.code, name: 'Guest', character: 1 });
    const disconnected = new Promise<void>((resolve) => guest.on('room:state', (room: RoomView) => {
      if (room.players.find((player) => player.id === created.session.playerId)?.connected === false) resolve();
    }));
    host.disconnect();
    await disconnected;
    const replacement = await socket(url);
    expect((await emitAck(replacement, 'room:resume', created.session)).ok).toBe(true);
    const takeover = await socket(url);
    expect((await emitAck(takeover, 'room:resume', created.session)).ok).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(store.records.get(created.session.code)?.hostId).toBe(created.session.playerId);
    expect((await emitAck(takeover, 'room:ready', { ready: true })).ok).toBe(true);
  });

  it('rejects an old socket command that was queued behind a seat takeover', async () => {
    const { url, store } = await start();
    const clients = await Promise.all([socket(url), socket(url), socket(url)]);
    const created = await createRoom(clients[0]);
    await emitAck(clients[1], 'room:join', { code: created.session.code, name: 'B', character: 1 });
    await emitAck(clients[2], 'room:join', { code: created.session.code, name: 'C', character: 2 });
    for (const client of clients) await emitAck(client, 'room:ready', { ready: true });
    const started = await emitAck(clients[0], 'room:start', { firstPlayerId: created.session.playerId });
    const committedVersion = started.room!.game!.version;
    const replacement = await socket(url);
    const pause = store.pauseNextSave();
    const resume = emitAck(replacement, 'room:resume', created.session);
    await pause.started;
    (clients[0].emit as (...values: unknown[]) => void)('game:action', {
      requestId: 'takeover-race-0001',
      version: committedVersion,
      action: started.room!.game!.decision.options[0].action,
    }, () => undefined);
    pause.release();
    expect((await resume).ok).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(store.records.get(created.session.code)?.game?.version).toBe(committedVersion);
  });

  it('removes resigned seats and reopens the finished room for new friends', async () => {
    const { url, store } = await start();
    const clients = await Promise.all([socket(url), socket(url), socket(url)]);
    const created = await createRoom(clients[0]);
    const joinedB = await emitAck(clients[1], 'room:join', { code: created.session.code, name: 'B', character: 1 });
    await emitAck(clients[2], 'room:join', { code: created.session.code, name: 'C', character: 2 });
    for (const client of clients) await emitAck(client, 'room:ready', { ready: true });
    const firstStart = await emitAck(clients[0], 'room:start', { firstPlayerId: created.session.playerId });
    expect(firstStart.room?.game?.matchId).toMatch(/^[0-9a-f-]{36}$/);

    expect(await emitAck(clients[1], 'room:leave')).toEqual({ ok: true });
    expect(store.records.get(created.session.code)).toMatchObject({ status: 'playing', players: [{ id: created.session.playerId }, { id: expect.any(String) }] });
    expect(await emitAck(clients[2], 'room:leave')).toEqual({ ok: true });
    expect(store.records.get(created.session.code)).toMatchObject({ status: 'finished', players: [{ id: created.session.playerId }] });
    expect((await emitAck(clients[1], 'room:resume', joinedB.session!)).ok).toBe(false);
    const rematch = await emitAck(clients[0], 'room:rematch');
    expect(rematch.room?.status).toBe('lobby');
    expect(rematch.room?.game).toBeNull();
    expect(rematch.room?.players).toHaveLength(1);
    const newB = await emitAck(clients[1], 'room:join', { code: created.session.code, name: 'B Baru', character: 1 });
    const newC = await emitAck(clients[2], 'room:join', { code: created.session.code, name: 'C Baru', character: 2 });
    expect(newB.session?.playerId).not.toBe(joinedB.session?.playerId);
    expect(newC.ok).toBe(true);
    for (const client of clients) await emitAck(client, 'room:ready', { ready: true });
    const secondStart = await emitAck(clients[0], 'room:start', {});
    expect(secondStart.room?.status).toBe('playing');
    expect(secondStart.room?.game?.matchId).toMatch(/^[0-9a-f-]{36}$/);
    expect(secondStart.room?.game?.matchId).not.toBe(firstStart.room?.game?.matchId);
  });

  it('lets an eliminated spectator leave and deduplicates the command that finished the match', async () => {
    const { url, store } = await start();
    const clients = await Promise.all([socket(url), socket(url), socket(url)]);
    const created = await createRoom(clients[0]);
    await emitAck(clients[1], 'room:join', { code: created.session.code, name: 'B', character: 1 });
    await emitAck(clients[2], 'room:join', { code: created.session.code, name: 'C', character: 2 });
    for (const client of clients) await emitAck(client, 'room:ready', { ready: true });
    const started = await emitAck(clients[0], 'room:start', { firstPlayerId: created.session.playerId });
    const firstResign = await emitAck(clients[1], 'game:action', {
      requestId: 'resign-player-b', version: started.room!.game!.version, action: { type: 'resign' },
    });
    expect(firstResign.room?.status).toBe('playing');
    expect(await emitAck(clients[1], 'room:leave')).toEqual({ ok: true });
    expect(store.records.get(created.session.code)?.players).toHaveLength(2);
    expect(store.records.get(created.session.code)?.game?.version).toBe(firstResign.room?.game?.version);

    const finishingCommand = {
      requestId: 'resign-player-c', version: firstResign.room!.game!.version, action: { type: 'resign' },
    };
    const finished = await emitAck(clients[2], 'game:action', finishingCommand);
    expect(finished.room?.status).toBe('finished');
    const duplicate = await emitAck(clients[2], 'game:action', finishingCommand);
    expect(duplicate.ok).toBe(true);
    expect(duplicate.room?.status).toBe('finished');
    expect(duplicate.room?.game?.version).toBe(finished.room?.game?.version);
  });

  it('does not acknowledge or broadcast a lobby mutation when persistence fails', async () => {
    const { url, store } = await start();
    const host = await socket(url);
    const guest = await socket(url);
    const created = await createRoom(host);
    let broadcasts = 0;
    host.on('room:state', () => { broadcasts += 1; });
    store.failNextSave = true;
    const failed = await emitAck(guest, 'room:join', { code: created.session.code, name: 'Guest', character: 1 });
    expect(failed).toMatchObject({ ok: false, error: 'Perubahan gagal disimpan. Coba lagi.' });
    expect(responseCode(failed)).toBe('RETRYABLE');
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(broadcasts).toBe(0);
    expect(store.records.get(created.session.code)?.players).toHaveLength(1);
  });

  it('keeps the committed game version and emits nothing when an action save fails', async () => {
    const { url, store } = await start();
    const clients = await Promise.all([socket(url), socket(url), socket(url)]);
    const created = await createRoom(clients[0]);
    await emitAck(clients[1], 'room:join', { code: created.session.code, name: 'B', character: 1 });
    await emitAck(clients[2], 'room:join', { code: created.session.code, name: 'C', character: 2 });
    for (const client of clients) await emitAck(client, 'room:ready', { ready: true });
    const started = await emitAck(clients[0], 'room:start', { firstPlayerId: created.session.playerId });
    await new Promise((resolve) => setTimeout(resolve, 20));
    let broadcasts = 0;
    clients[1].on('room:state', () => { broadcasts += 1; });
    store.failNextSave = true;
    const failed = await emitAck(clients[0], 'game:action', {
      requestId: 'failed-save-0001',
      version: started.room!.game!.version,
      action: started.room!.game!.decision.options[0].action,
    });
    expect(failed).toMatchObject({ ok: false, error: 'Perubahan gagal disimpan. Coba lagi.' });
    expect(responseCode(failed)).toBe('RETRYABLE');
    expect(failed.room?.game?.version).toBe(started.room?.game?.version);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(broadcasts).toBe(0);
    expect(store.records.get(created.session.code)?.game?.version).toBe(started.room?.game?.version);
  });

  it('returns concise Indonesian validation errors without exposing Zod details', async () => {
    const { url } = await start();
    const client = await socket(url);
    const blank = await emitAck(client, 'room:create', { name: '   ', character: 0 });
    expect(blank).toEqual({ ok: false, error: 'Nama pemain wajib diisi.', code: 'VALIDATION' });
    expect(blank.error).not.toContain('invalid_type');
    const long = await emitAck(client, 'room:create', { name: '123456789012345678901', character: 0 });
    expect(long).toEqual({ ok: false, error: 'Nama pemain maksimal 20 karakter.', code: 'VALIDATION' });
    const badCode = await emitAck(client, 'room:join', { code: 'abc', name: 'Tamu', character: 0 });
    expect(badCode).toEqual({ ok: false, error: 'Kode ruang harus terdiri dari 6 karakter yang valid.', code: 'VALIDATION' });
  });

  it('expires stale rooms at startup and reports other seats disconnected after restart', async () => {
    const store = new MemoryStore();
    const tokenA = 'a'.repeat(43);
    const tokenB = 'b'.repeat(43);
    const hash = (token: string) => createHash('sha256').update(token).digest('hex');
    const makeRecord = (code: string, updatedAt: string): RoomRecord => ({
      code, hostId: 'p1', status: 'lobby', game: null, requests: {},
      createdAt: updatedAt, updatedAt,
      players: [
        { id: 'p1', name: 'Satu', character: 0, ready: false, connected: true, tokenHash: hash(tokenA) },
        { id: 'p2', name: 'Dua', character: 1, ready: false, connected: true, tokenHash: hash(tokenB) },
      ],
    });
    store.records.set('OLD234', makeRecord('OLD234', '2026-10-17T00:00:00.000Z'));
    store.records.set('NEW234', makeRecord('NEW234', '2026-10-17T00:00:09.500Z'));
    const server = await createGameServer({
      store, staticDir: false, now: () => new Date('2026-10-17T00:00:10.000Z'), roomTtlMs: 1_000,
    });
    const port = await server.listen(0);
    servers.push(server);
    expect(store.records.has('OLD234')).toBe(false);
    const client = await socket(`http://127.0.0.1:${port}`);
    const resumed = await emitAck(client, 'room:resume', { code: 'NEW234', playerId: 'p1', token: tokenA });
    expect(resumed.room?.players.find((player) => player.id === 'p1')?.connected).toBe(true);
    expect(resumed.room?.players.find((player) => player.id === 'p2')?.connected).toBe(false);
  });
});
