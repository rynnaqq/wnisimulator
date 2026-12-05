import { applyAdminAbuseAction, applyGameAction, createGame, getGameView, redactAdminAbuseFromGameView, resumeGameFlow } from '../../game/src/index.ts';
import { parseAdminAbuseAction, type AdminAbuseAction } from '../../game/src/admin-abuse.ts';
import { chooseBotAction } from '../../game/src/bots.ts';
import type { CardCopies, GameAction, PlayerSeed } from '../../game/src/types.ts';
import type { RoomClosure, RoomView, ServerResponse } from '../../protocol/src/index.ts';
import type {
  CloudCommand, CloudPlayer, CloudRoom, CloudStore, CommitInput, CommitResult, Projection,
} from './types.ts';

const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
const PRESENCE_TTL_MS = 90 * 1000;
const MAX_ATTEMPTS = 4;
const CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REQUEST_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,99}$/;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const EVENTS = new Set([
  'room:create', 'room:join', 'room:resume', 'room:heartbeat', 'room:ready',
  'room:start', 'room:leave', 'room:rematch', 'room:abandon', 'game:action', 'game:admin-abuse',
  'room:add-bot', 'room:remove-bot',
]);
const ACTION_KEYS = new Set(['type', 'tileId', 'cardId', 'playerId', 'optionId', 'index', 'value']);

type ResponseCode = NonNullable<ServerResponse['code']>;
type ParsedCommand = CloudCommand & { event: string; requestId: string; payload?: unknown };

class ClientError extends Error {
  constructor(message: string, readonly code?: ResponseCode) { super(message); }
}

const clone = <T>(value: T): T => structuredClone(value);
const isRecord = (value: unknown): value is Record<string, unknown> => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};
const hasOnlyKeys = (value: Record<string, unknown>, keys: readonly string[]) => Object.keys(value).every((key) => keys.includes(key));
const fail = (message: string, code?: ResponseCode): ServerResponse => ({ ok: false, error: message, ...(code ? { code } : {}) });
const clientFailure = (error: unknown): ServerResponse => error instanceof ClientError
  ? fail(error.message, error.code)
  : fail('Perubahan gagal disimpan. Coba lagi.', 'RETRYABLE');

function parseActor(actor: string): string {
  if (typeof actor !== 'string' || !UUID_PATTERN.test(actor)) {
    throw new ClientError('Sesi login tidak valid.', 'INVALID_SESSION');
  }
  return actor.toLowerCase();
}

function parseCode(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new ClientError('Kode ruang tidak valid.', 'VALIDATION');
  const code = value.trim().toUpperCase();
  if (!CODE_PATTERN.test(code)) throw new ClientError('Kode ruang harus terdiri dari 6 karakter yang valid.', 'VALIDATION');
  return code;
}

function parseName(value: unknown): string {
  if (typeof value !== 'string') throw new ClientError('Nama pemain wajib diisi.', 'VALIDATION');
  const name = value.trim();
  if (!name) throw new ClientError('Nama pemain wajib diisi.', 'VALIDATION');
  if (name.length > 24) throw new ClientError('Nama pemain maksimal 24 karakter.', 'VALIDATION');
  return name;
}

function parseCharacter(value: unknown): number {
  if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > 4) {
    throw new ClientError('Pilihan karakter tidak valid.', 'VALIDATION');
  }
  return value as number;
}

function strictObject(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!isRecord(value) || !hasOnlyKeys(value, keys)) throw new ClientError('Data permintaan tidak valid.', 'VALIDATION');
  return value;
}

function emptyPayload(value: unknown): undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value) || Object.keys(value).length !== 0) throw new ClientError('Data permintaan tidak valid.', 'VALIDATION');
  return undefined;
}

function parseAction(value: unknown): GameAction {
  const input = strictObject(value, [...ACTION_KEYS]);
  if (!Object.hasOwn(input, 'type') || typeof input.type !== 'string' || input.type.length < 1 || input.type.length > 40) {
    throw new ClientError('Aksi permainan tidak valid.', 'VALIDATION');
  }
  for (const key of ['tileId', 'cardId', 'playerId', 'optionId'] as const) {
    const entry = input[key];
    if (entry !== undefined && (typeof entry !== 'string' || entry.length > 80)) {
      throw new ClientError('Aksi permainan tidak valid.', 'VALIDATION');
    }
  }
  if (input.index !== undefined && !Number.isInteger(input.index)) throw new ClientError('Aksi permainan tidak valid.', 'VALIDATION');
  if (input.value !== undefined && (typeof input.value !== 'number' || !Number.isFinite(input.value))) {
    throw new ClientError('Aksi permainan tidak valid.', 'VALIDATION');
  }
  return clone(input) as unknown as GameAction;
}

function parsePayload(event: string, value: unknown): unknown {
  if (event === 'room:create' || event === 'room:join') {
    const input = strictObject(value, event === 'room:create' ? ['name', 'character', 'bots'] : ['name', 'character']);
    if (!Object.hasOwn(input, 'name') || !Object.hasOwn(input, 'character')) throw new ClientError('Data permintaan tidak valid.', 'VALIDATION');
    if (input.bots !== undefined && (!Number.isInteger(input.bots) || (input.bots as number) < 0 || (input.bots as number) > 4)) throw new ClientError('Jumlah komputer harus 0–4.', 'VALIDATION');
    return { name: parseName(input.name), character: parseCharacter(input.character), ...(input.bots === undefined ? {} : { bots: input.bots }) };
  }
  if (event === 'room:add-bot') {
    const input = value === undefined ? {} : strictObject(value, ['character']);
    return input.character === undefined ? {} : { character: parseCharacter(input.character) };
  }
  if (event === 'room:remove-bot') {
    const input = strictObject(value, ['playerId']);
    if (typeof input.playerId !== 'string' || !UUID_PATTERN.test(input.playerId)) throw new ClientError('Komputer tidak valid.', 'VALIDATION');
    return { playerId: input.playerId.toLowerCase() };
  }
  if (event === 'room:ready') {
    const input = strictObject(value, ['ready']);
    if (!Object.hasOwn(input, 'ready') || typeof input.ready !== 'boolean') throw new ClientError('Status siap tidak valid.', 'VALIDATION');
    return { ready: input.ready };
  }
  if (event === 'room:start') {
    const input = value === undefined ? {} : strictObject(value, ['firstPlayerId']);
    if (input.firstPlayerId !== undefined && (typeof input.firstPlayerId !== 'string' || !UUID_PATTERN.test(input.firstPlayerId))) {
      throw new ClientError('Pemain pertama tidak valid.', 'VALIDATION');
    }
    return input.firstPlayerId === undefined ? {} : { firstPlayerId: input.firstPlayerId.toLowerCase() };
  }
  if (event === 'game:action') {
    const input = strictObject(value, ['version', 'action']);
    if (!Object.hasOwn(input, 'version') || !Object.hasOwn(input, 'action') || !Number.isInteger(input.version) || (input.version as number) < 0) throw new ClientError('Versi permainan tidak valid.', 'VALIDATION');
    return { version: input.version as number, action: parseAction(input.action) };
  }
  if (event === 'game:admin-abuse') {
    const input = strictObject(value, ['version', 'action']);
    if (!Object.hasOwn(input, 'version') || !Object.hasOwn(input, 'action') || !Number.isInteger(input.version) || (input.version as number) < 0) {
      throw new ClientError('Versi permainan tidak valid.', 'VALIDATION');
    }
    if (!isRecord(input.action)) throw new ClientError('Tindakan Admin Abuse tidak valid.', 'VALIDATION');
    try {
      return { version: input.version as number, action: parseAdminAbuseAction(input.action) };
    } catch {
      throw new ClientError('Tindakan Admin Abuse tidak valid.', 'VALIDATION');
    }
  }
  return emptyPayload(value);
}

function parseCommand(value: unknown): ParsedCommand {
  const input = strictObject(value, ['event', 'requestId', 'code', 'payload']);
  if (!Object.hasOwn(input, 'event') || !Object.hasOwn(input, 'requestId')) throw new ClientError('Data permintaan tidak valid.', 'VALIDATION');
  if (typeof input.event !== 'string' || !EVENTS.has(input.event)) throw new ClientError('Perintah tidak dikenal.', 'VALIDATION');
  if (typeof input.requestId !== 'string' || !REQUEST_PATTERN.test(input.requestId)) throw new ClientError('ID permintaan tidak valid.', 'VALIDATION');
  const code = parseCode(input.code);
  if (input.event === 'room:join' && !code) throw new ClientError('Kode ruang wajib diisi.', 'VALIDATION');
  if (input.event === 'room:create' && code) throw new ClientError('Pembuatan ruang tidak menerima kode ruang.', 'VALIDATION');
  const payload = parsePayload(input.event, input.payload);
  return { event: input.event, requestId: input.requestId, ...(code ? { code } : {}), ...(payload === undefined ? {} : { payload }) };
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (isRecord(value)) {
    return Object.fromEntries(Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => [key, canonical(entry)]));
  }
  return value;
}

async function fingerprint(command: ParsedCommand): Promise<string> {
  const body = JSON.stringify(canonical({ event: command.event, code: command.code, payload: command.payload }));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function defaultCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => ALPHABET[byte % ALPHABET.length]).join('');
}

function secureRandom(): number {
  const value = new Uint32Array(1);
  crypto.getRandomValues(value);
  return value[0] / 0x1_0000_0000;
}

function isConnected(player: CloudPlayer, now: number): boolean {
  return player.isBot === true || now - player.lastSeenAt <= PRESENCE_TTL_MS;
}

function makeBot(players: CloudPlayer[], timestamp: number, preferred?: number): CloudPlayer {
  const used = new Set(players.map((player) => player.character));
  const character = preferred !== undefined && !used.has(preferred) ? preferred : [0, 1, 2, 3, 4].find((value) => !used.has(value));
  if (character === undefined || players.length >= 5) throw new ClientError('Ruang sudah penuh.');
  return { id: crypto.randomUUID(), name: `Komputer ${character + 1}`, character, ready: true, lastSeenAt: timestamp, isBot: true };
}

function scheduleBot(room: CloudRoom, previous: CloudRoom, timestamp: number): void {
  const bot = room.players.find((player) => player.id === room.game?.decision.playerId && player.isBot);
  if (room.status !== 'playing' || !bot || !room.game?.decision.options.length) { delete room.nextBotActionAt; return; }
  room.nextBotActionAt = previous.game?.version === room.game.version && previous.nextBotActionAt !== undefined
    ? previous.nextBotActionAt : timestamp + 900;
}

function hostIsConnected(room: CloudRoom, now: number): boolean {
  const host = room.players.find((player) => player.id === room.hostId);
  return !!host && isConnected(host, now);
}

function chooseHost(room: CloudRoom, now: number): CloudPlayer | undefined {
  const humans = room.players.filter((player) => !player.isBot);
  const active = (player: CloudPlayer) => !room.game
    || room.game.players.some((gamePlayer) => gamePlayer.id === player.id && gamePlayer.status === 'active');
  return humans.find((player) => isConnected(player, now) && active(player))
    ?? humans.find((player) => isConnected(player, now))
    ?? humans.find(active)
    ?? humans[0];
}

function closeRoom(room: CloudRoom, reason: RoomClosure['reason']): void {
  room.status = 'abandoned';
  room.closedReason = reason;
  room.players = [];
  room.hostId = '';
  room.game = null;
  delete room.nextBotActionAt;
}

function closedResponse(room: Pick<CloudRoom, 'code' | 'closedReason'>): ServerResponse {
  return { ok: true, closed: { code: room.code, reason: room.closedReason ?? 'expired' } };
}

function removePlayer(
  room: CloudRoom,
  playerId: string,
  timestamp: number,
  rng: () => number,
  emptyReason: 'host_left' | 'host_timeout',
): void {
  if (room.status === 'playing' && room.game) {
    const gamePlayer = room.game.players.find((player) => player.id === playerId);
    if (gamePlayer?.status === 'active') room.game = applyGameAction(room.game, playerId, { type: 'resign' }, rng, timestamp);
    room.status = room.game.status === 'finished' ? 'finished' : 'playing';
  }
  const wasHost = room.hostId === playerId;
  room.players = room.players.filter((player) => player.id !== playerId);
  if (!wasHost) return;
  const successor = chooseHost(room, timestamp);
  if (!successor) {
    closeRoom(room, emptyReason);
    return;
  }
  room.hostId = successor.id;
  // A newly elected fallback gets a full lease to reconnect before another
  // command can time it out. Connected candidates simply renew that lease.
  successor.lastSeenAt = timestamp;
}

function isActiveAdminParticipant(room: CloudRoom, viewerId: string): boolean {
  const viewer = room.players.find((player) => player.id === viewerId);
  return viewer?.isAdmin === true && !viewer.isBot && room.status === 'playing'
    && room.game?.status === 'playing'
    && room.game.players.some(player => player.id === viewerId && player.status === 'active');
}

function roomView(room: CloudRoom, viewerId: string, now: number): RoomView {
  return {
    code: room.code,
    hostId: room.hostId,
    status: room.status,
    players: room.players.map((player) => ({
      id: player.id,
      name: player.name,
      character: player.character,
      ready: player.ready,
      connected: isConnected(player, now),
      ...(player.isBot ? { isBot: true } : {}),
      ...(!player.isBot && player.isAdmin && player.showAdminBadge !== false ? { isAdmin: true } : {}),
    })),
    myPlayerId: viewerId,
    game: room.game ? getGameView(room.game, viewerId, { includeAdminAbuse: isActiveAdminParticipant(room, viewerId), now }) : null,
    revision: room.revision,
    ...(room.nextBotActionAt === undefined ? {} : { botActionAt: room.nextBotActionAt }),
  };
}

export function projections(room: CloudRoom, now: number): Projection[] {
  return room.players.filter((player) => !player.isBot).map((player) => ({
    user_id: player.id,
    room_code: room.code,
    revision: room.revision,
    view: roomView(room, player.id, now),
  }));
}

function responseFor(room: CloudRoom, actor: string, now: number): ServerResponse {
  return { ok: true, room: roomView(room, actor, now) };
}

function projectSavedResponse(response: ServerResponse, includeAdminAbuse: boolean, current?: CloudRoom | null): ServerResponse {
  const projected = clone(response);
  if (!projected.room) return projected;
  if (projected.room.game && !includeAdminAbuse) projected.room.game = redactAdminAbuseFromGameView(projected.room.game);
  const badges = new Map((current?.players ?? []).map((player) => [player.id, player.isAdmin === true && player.showAdminBadge !== false]));
  projected.room.players = projected.room.players.map((player) => {
    const copy = { ...player };
    delete copy.isAdmin;
    if (badges.get(player.id) === true) copy.isAdmin = true;
    return copy;
  });
  return projected;
}

function resultResponse(result: CommitResult, input: CommitInput): ServerResponse | null {
  if (result.status === 'committed') return input.response;
  if (result.status === 'duplicate') {
    if (result.fingerprint !== input.fingerprint) return fail('ID permintaan sudah dipakai untuk perintah lain.', 'VALIDATION');
    return result.response;
  }
  if (result.status === 'request_mismatch') return fail('ID permintaan sudah dipakai untuk perintah lain.', 'VALIDATION');
  if (result.status === 'seat_conflict') return fail('Akun ini sudah memiliki kursi aktif di ruang lain.');
  return null;
}

export interface CloudServiceOptions {
  /** Keep existing cosmetic flags when a trusted continuity session cannot refresh roles. Grants no privilege. */
  preservePublicBadge?: boolean;
  now?: () => number;
  rng?: () => number;
  makeCode?: () => string;
  trustedActor?: { id: string; isAdmin: boolean; showAdminBadge?: boolean };
  loadCardCopies?: () => Promise<CardCopies>;
}

function replayableRng(source: () => number) {
  const values: number[] = [];
  let cursor = 0;
  return {
    reset: () => { cursor = 0; },
    next: () => {
      if (cursor === values.length) values.push(source());
      const value = values[cursor];
      cursor += 1;
      return value;
    },
  };
}

export function createCloudService(store: CloudStore, options: CloudServiceOptions = {}) {
  const now = options.now ?? Date.now;
  const rng = options.rng ?? secureRandom;
  const makeCode = options.makeCode ?? defaultCode;

  async function requireAdminPlayer(room: CloudRoom, actor: string): Promise<void> {
    if (options.trustedActor?.id !== actor || options.trustedActor.isAdmin !== true) {
      throw new ClientError('Akses admin diperlukan.');
    }
    if (await store.findRoom(actor) !== room.code) throw new ClientError('Kursi pemain tidak lagi tersedia.');
    if (!room.game || room.status !== 'playing' || room.game.status !== 'playing') {
      throw new ClientError('Tidak ada permainan yang sedang berjalan.');
    }
    const seat = room.players.find((player) => player.id === actor);
    const player = room.game.players.find((entry) => entry.id === actor);
    if (!seat || seat.isBot || !player || player.status !== 'active') {
      throw new ClientError('Admin harus menjadi pemain aktif di pertandingan ini.');
    }
  }

  async function checkSaved(actor: string, command: ParsedCommand, hash: string): Promise<ServerResponse | null> {
    const saved = await store.readRequest(actor, command.requestId);
    if (!saved) return null;
    if (saved.fingerprint !== hash) return fail('ID permintaan sudah dipakai untuk perintah lain.', 'VALIDATION');
    if (saved.response.room) {
      const room = await store.loadRoom(saved.response.room.code);
      if (!room || room.status === 'abandoned') {
        return command.event === 'room:resume' || command.event === 'room:heartbeat'
          ? closedResponse(room ?? { code: saved.response.room.code })
          : fail('Ruang sudah ditutup.');
      }
      if (!room.players.some((player) => player.id === actor && !player.isBot)
        || await store.findRoom(actor) !== room.code) {
        return fail('Kursi pemain tidak lagi tersedia.');
      }
      if (command.event === 'game:admin-abuse') await requireAdminPlayer(room, actor);
      return responseFor(room, actor, now());
    }
    return saved.response;
  }

  async function projectResponse(actor: string, response: ServerResponse, committedRoom?: CloudRoom): Promise<ServerResponse> {
    if (!response.room) return response;
    const room = committedRoom ?? await store.loadRoom(response.room.code);
    if (!room || room.status === 'abandoned') return fail('Ruang sudah ditutup.');
    if (!room.players.some((player) => player.id === actor && !player.isBot)
      || (!committedRoom && await store.findRoom(actor) !== room.code)) {
      return fail('Kursi pemain tidak lagi tersedia.');
    }
    const verifiedAdmin = options.trustedActor?.id === actor && options.trustedActor.isAdmin === true;
    const seat = room.players.find(player => player.id === actor && !player.isBot);
    const includeSecrets = verifiedAdmin && response.room.myPlayerId === actor
      && isActiveAdminParticipant(room, actor);
    const projected = projectSavedResponse(response, includeSecrets, room);
    const own = projected.room?.players.find(player => player.id === actor);
    if (own) {
      delete own.isAdmin;
      if (options.preservePublicBadge && seat?.isAdmin === true && seat.showAdminBadge !== false) own.isAdmin = true;
      else if (verifiedAdmin && seat?.isAdmin === true && seat.showAdminBadge !== false && options.trustedActor?.showAdminBadge !== false) own.isAdmin = true;
    }
    return projected;
  }

  async function expire(room: CloudRoom, actor: string, timestamp: number): Promise<CloudRoom | null> {
    let current = room;
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      if (current.status === 'abandoned') return current;
      if (timestamp - current.updatedAt <= ROOM_TTL_MS) return null;
      const next = clone(current);
      closeRoom(next, 'expired');
      next.revision += 1;
      next.updatedAt = timestamp;
      // Expiry is server-authorized cleanup. The service-only SQL RPC requires
      // an existing member for a transition that removes every seat. An outsider
      // may trigger the expired-lease check, but never chooses this principal.
      const expiryActor = current.players.some((player) => player.id === actor) ? actor : current.hostId;
      const input: CommitInput = {
        actor: expiryActor,
        // Client request IDs are at most 100 characters; reserve a disjoint
        // internal receipt namespace within the SQL RPC's 128-character limit.
        requestId: `expiry.${current.code}.${current.revision}.${actor}`.padEnd(101, '_'),
        fingerprint: `expired:${current.code}:${current.revision}`,
        expectedRevision: current.revision,
        record: next,
        views: [],
        response: closedResponse(next),
      };
      const result = await store.commit(input);
      if (result.status === 'committed') return next;
      if (result.status !== 'conflict' && result.status !== 'duplicate') return null;
      const reloaded = await store.loadRoom(current.code);
      if (!reloaded) return { ...next, closedReason: 'expired' };
      current = reloaded;
    }
    return null;
  }

  async function transferTimedOutHost(
    room: CloudRoom,
    timestamp: number,
    timeoutRng: ReturnType<typeof replayableRng>,
  ): Promise<boolean> {
    timeoutRng.reset();
    const next = clone(room);
    removePlayer(next, room.hostId, timestamp, timeoutRng.next, 'host_timeout');
    scheduleBot(next, room, timestamp);
    next.revision = room.revision + 1;
    next.updatedAt = timestamp;
    const input: CommitInput = {
      actor: room.hostId,
      requestId: `timeout.${room.code}.${room.revision}.${room.hostId}`.padEnd(101, '_'),
      fingerprint: `host_timeout:${room.code}:${room.revision}:${room.hostId}`,
      expectedRevision: room.revision,
      record: next,
      views: projections(next, timestamp),
      response: next.status === 'abandoned' ? closedResponse(next) : { ok: true },
    };
    const result = await store.commit(input);
    return result.status === 'committed' || result.status === 'duplicate';
  }

  async function resolveCode(actor: string, command: ParsedCommand): Promise<string | null> {
    return command.code ?? store.findRoom(actor);
  }

  async function createRoom(actor: string, command: ParsedCommand, hash: string): Promise<{ response: ServerResponse; committedRoom?: CloudRoom }> {
    const occupied = await store.findRoom(actor);
    if (occupied) {
      const existing = await store.loadRoom(occupied);
      if (existing && now() - existing.updatedAt > ROOM_TTL_MS) await expire(existing, actor, now());
      else if (existing?.players.some((player) => player.id === actor)) return { response: fail('Akun ini sudah memiliki kursi aktif di ruang lain.') };
    }
    const payload = command.payload as { name: string; character: number; bots?: number };
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const timestamp = now();
      const code = parseCode(makeCode());
      if (!code) return { response: fail('Gagal membuat kode ruang. Coba lagi.', 'RETRYABLE') };
      const player: CloudPlayer = { id: actor, name: payload.name, character: payload.character, ready: false, lastSeenAt: timestamp };
      if (options.trustedActor?.id === actor && options.trustedActor.isAdmin) {
        player.isAdmin = true;
        player.showAdminBadge = options.trustedActor.showAdminBadge !== false;
      }
      const room: CloudRoom = {
        code, hostId: actor, status: 'lobby', players: [player], game: null,
        revision: 1, createdAt: timestamp, updatedAt: timestamp,
      };
      for (let index = 0; index < (payload.bots ?? 0); index += 1) room.players.push(makeBot(room.players, timestamp));
      const response = responseFor(room, actor, timestamp);
      const input: CommitInput = {
        actor, requestId: command.requestId, fingerprint: hash, expectedRevision: 0,
        record: room, views: projections(room, timestamp), response,
      };
      const commitResult = await store.commit(input);
      const resolved = resultResponse(commitResult, input);
      if (resolved) return { response: resolved, committedRoom: commitResult.status === 'committed' ? room : undefined };
    }
    return { response: fail('Ruang sedang sibuk. Coba lagi.', 'RETRYABLE') };
  }

  async function mutateRoom(
    actor: string,
    command: ParsedCommand,
    hash: string,
    commandRng: ReturnType<typeof replayableRng>,
  ): Promise<{ response: ServerResponse; committedRoom?: CloudRoom }> {
    const timeoutRng = replayableRng(rng);
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      commandRng.reset();
      const timestamp = now();
      const code = await resolveCode(actor, command);
      if (!code) {
        if (command.event === 'room:resume' || command.event === 'room:heartbeat') return { response: { ok: true } };
        return { response: fail('Masuk atau kembali ke ruang terlebih dahulu.') };
      }
      const current = await store.loadRoom(code);
      if (!current || current.status === 'abandoned') {
        if (command.event === 'room:resume' || command.event === 'room:heartbeat') return { response: closedResponse(current ?? { code }) };
        return { response: fail('Ruang tidak ditemukan.') };
      }
      if (command.event === 'game:admin-abuse') {
        try { await requireAdminPlayer(current, actor); }
        catch (error) { return { response: clientFailure(error) }; }
      }
      if (timestamp - current.updatedAt > ROOM_TTL_MS) {
        const expired = await expire(current, actor, timestamp);
        if (!expired) continue;
        if (command.event === 'room:resume' || command.event === 'room:heartbeat') return { response: closedResponse(expired) };
        return { response: fail('Ruang sudah kedaluwarsa.') };
      }
      if (!hostIsConnected(current, timestamp)) {
        if (await transferTimedOutHost(current, timestamp, timeoutRng)) attempt = -1;
        continue;
      }
      if (current.players.some((player) => player.id === actor && player.isBot)) return { response: fail('Komputer hanya dapat dikendalikan server.', 'INVALID_SESSION') };
      if (command.event === 'room:join') {
        const occupied = await store.findRoom(actor);
        if (occupied) return { response: fail('Akun ini sudah memiliki kursi aktif di ruang lain.') };
      } else if (!current.players.some((player) => player.id === actor)) {
        if (command.event === 'room:resume' || command.event === 'room:heartbeat') return { response: { ok: true } };
        return { response: fail('Kursi pemain tidak lagi tersedia.') };
      }

      const next = clone(current);
      const actorPlayer = next.players.find((player) => player.id === actor);
      if (actorPlayer) {
        actorPlayer.lastSeenAt = timestamp;
        if (options.trustedActor?.id === actor && options.trustedActor.isAdmin === true) {
          actorPlayer.isAdmin = true;
          actorPlayer.showAdminBadge = options.trustedActor.showAdminBadge !== false;
        } else if (!options.preservePublicBadge) {
          delete actorPlayer.isAdmin;
          delete actorPlayer.showAdminBadge;
        }
      }
      let responseWithoutRoom = false;

      try {
        if (command.event === 'room:join') {
          const payload = command.payload as { name: string; character: number };
          if (next.status !== 'lobby') throw new ClientError('Permainan sudah dimulai.');
          if (next.players.length >= 5) throw new ClientError('Ruang sudah penuh.');
          const used = new Set(next.players.map((player) => player.character));
          const character = used.has(payload.character) ? [0, 1, 2, 3, 4].find((value) => !used.has(value)) : payload.character;
          if (character === undefined) throw new ClientError('Tidak ada karakter yang tersedia.');
          next.players.push({ id: actor, name: payload.name, character, ready: false, lastSeenAt: timestamp });
          if (options.trustedActor?.id === actor && options.trustedActor.isAdmin) {
            next.players.at(-1)!.isAdmin = true;
            next.players.at(-1)!.showAdminBadge = options.trustedActor.showAdminBadge !== false;
          }
        } else if (command.event === 'room:add-bot' || command.event === 'room:remove-bot') {
          if (actor !== next.hostId) throw new ClientError('Hanya tuan rumah yang dapat mengatur komputer.');
          if (next.status !== 'lobby') throw new ClientError('Komputer hanya dapat diatur di lobi.');
          if (command.event === 'room:add-bot') {
            next.players.push(makeBot(next.players, timestamp, (command.payload as { character?: number }).character));
          } else {
            const target = next.players.find((player) => player.id === (command.payload as { playerId: string }).playerId);
            if (!target?.isBot) throw new ClientError('Hanya kursi komputer yang dapat dihapus.');
            next.players = next.players.filter((player) => player.id !== target.id);
          }
        } else if (command.event === 'room:ready') {
          if (next.status !== 'lobby') throw new ClientError('Status siap hanya dapat diubah sebelum permainan.');
          actorPlayer!.ready = (command.payload as { ready: boolean }).ready;
        } else if (command.event === 'room:start') {
          if (actor !== next.hostId) throw new ClientError('Hanya tuan rumah yang dapat memulai permainan.');
          if (next.status !== 'lobby') throw new ClientError('Ruang tidak berada di lobi.');
          if (next.players.length < 2) throw new ClientError('Minimal 2 pemain diperlukan.');
          if (next.players.some((player) => !player.ready || !isConnected(player, timestamp))) throw new ClientError('Semua pemain harus terhubung dan siap.');
          const { firstPlayerId } = command.payload as { firstPlayerId?: string };
          if (firstPlayerId && !next.players.some((player) => player.id === firstPlayerId)) throw new ClientError('Pemain pertama tidak ada di ruang ini.');
          const first = firstPlayerId ?? next.players[0].id;
          const firstIndex = next.players.findIndex((player) => player.id === first);
          const ordered = [...next.players.slice(firstIndex), ...next.players.slice(0, firstIndex)];
          const seeds: PlayerSeed[] = ordered.map(({ id, name, character }) => ({ id, name, character }));
          next.game = createGame(seeds, commandRng.next, await options.loadCardCopies?.() ?? {}, { randomizePropertyEconomy: true });
          next.game.matchId = `${next.code}:${next.revision + 1}`;
          next.status = 'playing';
          next.players.forEach((player) => { player.ready = player.isBot === true; });
        } else if (command.event === 'game:action') {
          const payload = command.payload as { version: number; action: GameAction };
          if (!next.game || next.status !== 'playing') throw new ClientError('Tidak ada permainan yang sedang berjalan.');
          if (payload.version !== next.game.version) throw new ClientError(`Versi permainan kedaluwarsa. Gunakan versi ${next.game.version}.`);
          try {
            next.game = payload.action.type !== 'resign' && next.game.decision.kind === 'jail' && next.game.decision.options.some(option => ['jail_roll', 'jail_pay'].includes(option.action.type))
              ? resumeGameFlow(next.game, commandRng.next, timestamp)
              : applyGameAction(next.game, actor, payload.action, commandRng.next, timestamp);
          } catch (error) {
            throw new ClientError(error instanceof Error ? error.message : 'Aksi tidak dapat diproses.');
          }
          next.status = next.game.status === 'finished' ? 'finished' : 'playing';
        } else if (command.event === 'game:admin-abuse') {
          const payload = command.payload as { version: number; action: AdminAbuseAction };
          if (payload.version !== next.game!.version) {
            throw new ClientError(`Versi permainan kedaluwarsa. Gunakan versi ${next.game!.version}.`);
          }
          try {
            const updatedGame = applyAdminAbuseAction(next.game!, actor, payload.action, commandRng.next);
            next.game = updatedGame;
            next.status = updatedGame.status === 'finished' ? 'finished' : 'playing';
          } catch (error) {
            throw new ClientError(error instanceof Error ? error.message : 'Tindakan Admin Abuse tidak dapat diproses.');
          }
        } else if (command.event === 'room:leave') {
          removePlayer(next, actor, timestamp, commandRng.next, 'host_left');
          responseWithoutRoom = true;
        } else if (command.event === 'room:rematch') {
          if (actor !== next.hostId) throw new ClientError('Hanya tuan rumah yang dapat membuka meja lagi.');
          if (next.status !== 'finished') throw new ClientError('Permainan belum selesai.');
          next.players = next.players.filter((player) => isConnected(player, timestamp));
          next.status = 'lobby';
          next.game = null;
          next.players.forEach((player) => { player.ready = player.isBot === true; });
        } else if (command.event === 'room:abandon') {
          if (actor !== next.hostId) throw new ClientError('Hanya tuan rumah yang dapat mengakhiri ruang.');
          closeRoom(next, 'host_closed');
        }
        if (next.status === 'playing' && next.game) {
          const resumed = resumeGameFlow(next.game, commandRng.next, timestamp);
          if (resumed !== next.game) {
            next.game = resumed;
            next.status = resumed.status === 'finished' ? 'finished' : 'playing';
            scheduleBot(next, current, timestamp);
          }
        }
        if ((command.event === 'room:heartbeat' || command.event === 'room:resume') && next.status === 'playing' && next.game && next.nextBotActionAt !== undefined && next.nextBotActionAt <= timestamp) {
          const bot = next.players.find((player) => player.id === next.game!.decision.playerId && player.isBot);
          if (bot) {
            const action = chooseBotAction(getGameView(next.game, bot.id, { now: timestamp }), bot.id, commandRng.next);
            if (action) next.game = applyGameAction(next.game, bot.id, action, commandRng.next, timestamp);
            next.status = next.game.status === 'finished' ? 'finished' : 'playing';
          }
        }
        scheduleBot(next, current, timestamp);
      } catch (error) {
        const response = clientFailure(error);
        return {
          response: current.players.some((player) => player.id === actor)
            ? { ...response, room: roomView(current, actor, timestamp) }
            : response,
        };
      }

      next.revision = current.revision + 1;
      next.updatedAt = timestamp;
      const response: ServerResponse = responseWithoutRoom
        ? { ok: true }
        : next.status === 'abandoned' ? closedResponse(next) : responseFor(next, actor, timestamp);
      const input: CommitInput = {
        actor, requestId: command.requestId, fingerprint: hash, expectedRevision: current.revision,
        record: next, views: projections(next, timestamp), response,
      };
      const commitResult = await store.commit(input);
      const resolved = resultResponse(commitResult, input);
      if (resolved) return { response: resolved, committedRoom: commitResult.status === 'committed' ? next : undefined };
    }
    return { response: fail('Ruang sedang sibuk. Coba lagi.', 'RETRYABLE') };
  }

  return {
    async execute(untrustedActor: string, untrustedCommand: unknown): Promise<ServerResponse> {
      try {
        const actor = parseActor(untrustedActor);
        const command = parseCommand(untrustedCommand);
        if (command.event === 'game:admin-abuse' && (options.trustedActor?.id !== actor || options.trustedActor.isAdmin !== true)) {
          return fail('Akses admin diperlukan.');
        }
        const hash = await fingerprint(command);
        const saved = await checkSaved(actor, command, hash);
        if (saved) return await projectResponse(actor, saved);
        if (!await store.rateLimit(actor)) return fail('Terlalu banyak permintaan. Tunggu sebentar.', 'RETRYABLE');
        if (command.event === 'room:create') {
          const created = await createRoom(actor, command, hash);
          return await projectResponse(actor, created.response, created.committedRoom);
        }
        const mutated = await mutateRoom(actor, command, hash, replayableRng(rng));
        return await projectResponse(actor, mutated.response, mutated.committedRoom);
      } catch (error) {
        return clientFailure(error);
      }
    },
  };
}
