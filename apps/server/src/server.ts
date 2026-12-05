import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer as createHttpServer, type Server as HttpServer } from 'node:http';
import { resolve } from 'node:path';
import express from 'express';
import { Server as SocketServer, type Socket } from 'socket.io';
import { z } from 'zod';
import { applyGameAction, createGame, getGameView, resumeGameFlow } from '../../../packages/game/src/index';
import { chooseBotAction } from '../../../packages/game/src/bots';
import type { GameAction, PlayerSeed } from '../../../packages/game/src/types';
import type {
  ClientToServerEvents, CommandEnvelope, RoomClosure, RoomView, ServerResponse, ServerToClientEvents, Session,
} from '../../../packages/protocol/src/index';
import { createRoomStore, type RoomRecord, type RoomStore, type StoredPlayer } from './persistence';

type ClientSocket = Socket<ClientToServerEvents, ServerToClientEvents>;
type BoundSeat = { code: string; playerId: string };

export interface GameServerOptions {
  store?: RoomStore;
  clientOrigin?: string;
  staticDir?: string | false;
  rng?: () => number;
  now?: () => Date;
  roomTtlMs?: number;
  hostGraceMs?: number;
  botDelayMs?: number;
}

export interface GameServer {
  app: express.Express;
  httpServer: HttpServer;
  io: SocketServer<ClientToServerEvents, ServerToClientEvents>;
  listen(port?: number, host?: string): Promise<number>;
  close(): Promise<void>;
}

const nameSchema = z.string().trim().min(1).max(20);
const characterSchema = z.number().int().min(0).max(4);
const createSchema = z.object({ name: nameSchema, character: characterSchema, bots: z.number().int().min(0).max(4).optional() }).strict();
const joinSchema = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z2-9]{6}$/), name: nameSchema, character: characterSchema }).strict();
const sessionSchema = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z2-9]{6}$/), playerId: z.string().min(1), token: z.string().min(20) }).strict();
const actionSchema = z.object({
  type: z.string().min(1).max(40), tileId: z.string().max(80).optional(), cardId: z.string().max(80).optional(),
  playerId: z.string().max(80).optional(), optionId: z.string().max(80).optional(), index: z.number().int().optional(),
  value: z.number().finite().optional(),
}).strict();
const commandSchema = z.object({ requestId: z.string().min(8).max(100), version: z.number().int().nonnegative(), action: actionSchema }).strict();

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const clone = <T>(value: T): T => structuredClone(value);
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const canonical = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, entry]) => [key, canonical(entry)]));
  }
  return value;
};
const bodyHash = (value: unknown) => sha256(JSON.stringify(canonical(value)));
const safeEqual = (left: string, right: string) => {
  const a = Buffer.from(left, 'hex');
  const b = Buffer.from(right, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
};
class ClientError extends Error {}
type ResponseCode = 'INVALID_SESSION' | 'RETRYABLE' | 'VALIDATION';
class CodedClientError extends ClientError {
  constructor(message: string, readonly code: ResponseCode) { super(message); }
}
const errorMessage = (error: unknown) => {
  if (error instanceof ClientError) return error.message;
  if (error instanceof z.ZodError) {
    const issue = error.issues[0];
    const field = issue?.path[0];
    if (field === 'name') return issue.code === 'too_big' ? 'Nama pemain maksimal 20 karakter.' : 'Nama pemain wajib diisi.';
    if (field === 'code') return 'Kode ruang harus terdiri dari 6 karakter yang valid.';
    if (field === 'character') return 'Pilihan karakter tidak valid.';
    if (field === 'token' || field === 'playerId') return 'Kredensial sesi tidak valid.';
    if (field === 'ready') return 'Status siap tidak valid.';
    return 'Data permintaan tidak valid.';
  }
  return 'Perubahan gagal disimpan. Coba lagi.';
};
const errorCode = (error: unknown): ResponseCode | undefined => {
  if (error instanceof CodedClientError) return error.code;
  if (error instanceof z.ZodError) return 'VALIDATION';
  if (!(error instanceof ClientError)) return 'RETRYABLE';
  return undefined;
};

function applyAction(state: Parameters<typeof applyGameAction>[0], playerId: string, action: GameAction, rng?: () => number, now?: number) {
  try {
    if (action.type !== 'resign' && state.decision.kind === 'jail' && state.decision.options.some(option => ['jail_roll', 'jail_pay'].includes(option.action.type))) return resumeGameFlow(state, rng, now);
    return applyGameAction(state, playerId, action, rng, now);
  } catch (error) {
    throw new ClientError(error instanceof Error ? error.message : 'Aksi tidak dapat diproses.');
  }
}

export async function createGameServer(options: GameServerOptions = {}): Promise<GameServer> {
  const store = options.store ?? createRoomStore();
  const now = options.now ?? (() => new Date());
  const ttl = options.roomTtlMs ?? 24 * 60 * 60 * 1000;
  const hostGraceMs = options.hostGraceMs ?? 90_000;
  const botDelayMs = options.botDelayMs ?? 900;
  const rooms = new Map<string, RoomRecord>();
  const queues = new Map<string, Promise<void>>();
  const bindings = new Map<string, BoundSeat>();
  const activeSockets = new Map<string, string>();
  const hostTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const botTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const quizTimers = new Map<string, ReturnType<typeof setTimeout>>();
  let closing = false;

  for (const persisted of await store.loadAll()) {
    if (persisted.status === 'abandoned' || now().getTime() - new Date(persisted.updatedAt).getTime() > ttl) {
      await store.delete(persisted.code);
      continue;
    }
    persisted.players.forEach((player) => { player.connected = player.isBot === true; });
    if (persisted.game) {
      const resumed = resumeGameFlow(persisted.game, options.rng, now().getTime());
      if (resumed !== persisted.game) {
        persisted.game = resumed;
        persisted.status = resumed.status === 'finished' ? 'finished' : 'playing';
        delete persisted.nextBotActionAt;
        await store.save(persisted);
      }
    }
    rooms.set(persisted.code, persisted);
  }

  const app = express();
  app.disable('x-powered-by');
  app.get('/api/health', (_request, response) => response.json({ ok: true }));
  const staticDir = options.staticDir === undefined ? resolve('dist/client') : options.staticDir;
  if (staticDir && existsSync(staticDir)) {
    app.use(express.static(staticDir, { index: false }));
    app.use((request, response, next) => {
      if (request.method !== 'GET' || request.path.startsWith('/api/') || request.path.startsWith('/socket.io/')) return next();
      response.sendFile(resolve(staticDir, 'index.html'));
    });
  }

  const httpServer = createHttpServer(app);
  const configuredOrigin = options.clientOrigin ?? process.env.CLIENT_ORIGIN;
  const io = new SocketServer<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    maxHttpBufferSize: 32 * 1024,
    cors: configuredOrigin ? { origin: configuredOrigin, credentials: true } : undefined,
  });

  const key = (code: string, playerId: string) => `${code}:${playerId}`;
  const touch = (room: RoomRecord) => { room.updatedAt = now().toISOString(); };
  const serial = async <T>(code: string, operation: () => Promise<T>): Promise<T> => {
    const previous = queues.get(code) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolveGate) => { release = resolveGate; });
    const queued = previous.then(() => gate);
    queues.set(code, queued);
    await previous;
    try { return await operation(); } finally {
      release();
      if (queues.get(code) === queued) queues.delete(code);
    }
  };

  const roomView = (room: RoomRecord, playerId: string): RoomView => ({
    code: room.code,
    hostId: room.hostId,
    status: room.status,
    players: room.players.map(({ tokenHash: _tokenHash, ...player }) => player),
    myPlayerId: playerId,
    game: room.game ? getGameView(room.game, playerId, { now: now().getTime() }) : null,
    ...(room.nextBotActionAt === undefined ? {} : { botActionAt: room.nextBotActionAt }),
  });

  const emitViews = (room: RoomRecord) => {
    for (const player of room.players) {
      const socketId = activeSockets.get(key(room.code, player.id));
      if (socketId) io.to(socketId).emit('room:state', roomView(room, player.id));
    }
  };

  const responseFor = (room: RoomRecord, playerId: string): ServerResponse => ({ ok: true, room: roomView(room, playerId) });
  const fail = (ack: (response: ServerResponse) => void, message: string, code?: ResponseCode) => {
    const response: ServerResponse & { code?: ResponseCode } = { ok: false, error: message, ...(code ? { code } : {}) };
    ack(response);
  };

  const commit = async (next: RoomRecord) => {
    const bot = next.players.find((player) => player.id === next.game?.decision.playerId && player.isBot);
    const previous = rooms.get(next.code);
    if (next.status === 'playing' && bot && next.game?.decision.options.length) {
      next.nextBotActionAt = previous?.game?.version === next.game.version && previous.nextBotActionAt !== undefined
        ? previous.nextBotActionAt : now().getTime() + botDelayMs;
    } else delete next.nextBotActionAt;
    touch(next);
    await store.save(next);
    rooms.set(next.code, next);
    if (previous && previous.hostId !== next.hostId) {
      clearHostTimer(next.code);
      if (!activeSockets.has(key(next.code, next.hostId))) scheduleHostExpiry(next.code, next.hostId);
    }
    scheduleBot(next);
    scheduleQuiz(next);
  };

  function clearBotTimer(code: string) {
    const timer = botTimers.get(code);
    if (timer) clearTimeout(timer);
    botTimers.delete(code);
  }

  function scheduleBot(room: RoomRecord) {
    clearBotTimer(room.code);
    if (closing || room.status !== 'playing' || !room.game || room.nextBotActionAt === undefined) return;
    const version = room.game.version;
    const timer = setTimeout(() => {
      void serial(room.code, async () => {
        if (closing || botTimers.get(room.code) !== timer) return;
        botTimers.delete(room.code);
        const current = rooms.get(room.code);
        if (!current?.game || current.status !== 'playing' || current.game.version !== version || !activeSockets.has(key(current.code, current.hostId))) return;
        const bot = current.players.find((player) => player.id === current.game!.decision.playerId && player.isBot);
        if (!bot) return;
        const action = chooseBotAction(getGameView(current.game, bot.id, { now: now().getTime() }), bot.id, options.rng);
        if (!action) return;
        try {
          const next = clone(current);
          next.game = applyAction(current.game, bot.id, action, options.rng, now().getTime());
          next.status = next.game.status === 'finished' ? 'finished' : 'playing';
          await commit(next);
          emitViews(next);
        } catch { scheduleBot(current); }
      });
    }, Math.max(20, room.nextBotActionAt - now().getTime()));
    timer.unref();
    botTimers.set(room.code, timer);
  }

  const clearHostTimer = (code: string) => {
    const timer = hostTimers.get(code);
    if (timer) clearTimeout(timer);
    hostTimers.delete(code);
  };

  function clearQuizTimer(code: string) {
    const timer = quizTimers.get(code);
    if (timer) clearTimeout(timer);
    quizTimers.delete(code);
  }

  function scheduleQuiz(room: RoomRecord) {
    clearQuizTimer(room.code);
    const challenge = room.game?.jailQuiz;
    if (closing || room.status !== 'playing' || !challenge) return;
    const timer = setTimeout(() => {
      void serial(room.code, async () => {
        if (closing || quizTimers.get(room.code) !== timer) return;
        quizTimers.delete(room.code);
        const current = rooms.get(room.code);
        if (!current?.game || current.game.jailQuiz?.id !== challenge.id || current.status !== 'playing') return;
        const resumed = resumeGameFlow(current.game, options.rng, now().getTime());
        if (resumed === current.game) { scheduleQuiz(current); return; }
        const next = clone(current);
        next.game = resumed;
        next.status = resumed.status === 'finished' ? 'finished' : 'playing';
        try { await commit(next); emitViews(next); }
        catch { scheduleQuiz(current); }
      });
    }, Math.max(20, challenge.expiresAt - now().getTime()));
    timer.unref();
    quizTimers.set(room.code, timer);
  }

  const closeRoom = async (room: RoomRecord, reason: RoomClosure['reason'], requesterId?: string): Promise<RoomClosure> => {
    await store.delete(room.code);
    rooms.delete(room.code);
    clearHostTimer(room.code);
    clearBotTimer(room.code);
    clearQuizTimer(room.code);
    const closed: RoomClosure = { code: room.code, reason };
    for (const player of room.players) {
      const seatKey = key(room.code, player.id);
      const socketId = activeSockets.get(seatKey);
      activeSockets.delete(seatKey);
      if (socketId) {
        bindings.delete(socketId);
        if (socketId !== requesterId) io.to(socketId).emit('room:closed', closed);
      }
    }
    return closed;
  };

  const removeRoomWithoutClosure = async (room: RoomRecord) => {
    await store.delete(room.code);
    rooms.delete(room.code);
    clearHostTimer(room.code);
    clearBotTimer(room.code);
    clearQuizTimer(room.code);
    for (const player of room.players) {
      const seatKey = key(room.code, player.id);
      const socketId = activeSockets.get(seatKey);
      activeSockets.delete(seatKey);
      if (socketId) bindings.delete(socketId);
    }
  };

  const removePlayer = (room: RoomRecord, playerId: string): RoomRecord => {
    const next = clone(room);
    const departingHost = next.hostId === playerId;
    if (next.status === 'playing') {
      if (!next.game) throw new ClientError('Data permainan tidak tersedia.');
      const gamePlayer = next.game.players.find((candidate) => candidate.id === playerId);
      if (!gamePlayer) throw new ClientError('Pemain tidak ditemukan dalam permainan.');
      if (gamePlayer.status === 'active') {
        next.game = applyAction(next.game, playerId, { type: 'resign' }, options.rng, now().getTime());
        next.status = next.game.status === 'finished' ? 'finished' : 'playing';
      }
    }
    next.players = next.players.filter((candidate) => candidate.id !== playerId);
    const humans = next.players.filter((candidate) => !candidate.isBot);
    if (!humans.length || !departingHost) return next;
    const activeIds = new Set(next.game?.players.filter((candidate) => candidate.status === 'active').map((candidate) => candidate.id) ?? []);
    const successor = humans.find((candidate) => candidate.connected && activeIds.has(candidate.id))
      ?? humans.find((candidate) => candidate.connected)
      ?? humans[0];
    next.hostId = successor.id;
    return next;
  };

  const scheduleHostExpiry = (code: string, hostId: string) => {
    clearHostTimer(code);
    if (closing) return;
    const timer = setTimeout(() => {
      void serial(code, async () => {
        if (closing || hostTimers.get(code) !== timer) return;
        const current = rooms.get(code);
        if (!current || current.hostId !== hostId || activeSockets.has(key(code, hostId))) {
          clearHostTimer(code);
          return;
        }
        try {
          const next = removePlayer(current, hostId);
          if (!next.players.some((player) => !player.isBot)) await removeRoomWithoutClosure(next);
          else { await commit(next); emitViews(next); }
        }
        catch { scheduleHostExpiry(code, hostId); }
      });
    }, hostGraceMs);
    timer.unref();
    hostTimers.set(code, timer);
  };

  for (const room of rooms.values()) { scheduleHostExpiry(room.code, room.hostId); scheduleQuiz(room); }

  const validateSession = (session: Session): { room: RoomRecord; player: StoredPlayer } => {
    const room = rooms.get(session.code);
    const player = room?.players.find((candidate) => candidate.id === session.playerId);
    if (!room || !player || player.isBot || !safeEqual(player.tokenHash, sha256(session.token))) {
      throw new CodedClientError('Kredensial untuk kembali ke ruang ini tidak valid.', 'INVALID_SESSION');
    }
    return { room, player };
  };

  const bindSeat = (socket: ClientSocket, room: RoomRecord, player: StoredPlayer) => {
    if (room.hostId === player.id) clearHostTimer(room.code);
    const seatKey = key(room.code, player.id);
    const oldSocketId = activeSockets.get(seatKey);
    if (oldSocketId && oldSocketId !== socket.id) {
      io.to(oldSocketId).emit('room:error', 'Kursi ini dibuka di tab lain.');
      bindings.delete(oldSocketId);
      io.sockets.sockets.get(oldSocketId)?.disconnect(true);
    }
    bindings.set(socket.id, { code: room.code, playerId: player.id });
    activeSockets.set(seatKey, socket.id);
  };

  const makeSession = (code: string, player: StoredPlayer, token: string): Session => ({ code, playerId: player.id, token });
  const makePlayer = (name: string, character: number, token: string): StoredPlayer => ({
    id: randomBytes(16).toString('hex'), name, character, ready: false, connected: true, tokenHash: sha256(token),
  });
  const makeBot = (players: StoredPlayer[], preferred?: number): StoredPlayer => {
    const used = new Set(players.map((player) => player.character));
    const character = preferred !== undefined && !used.has(preferred) ? preferred : [0, 1, 2, 3, 4].find((value) => !used.has(value));
    if (character === undefined || players.length >= 5) throw new ClientError('Ruang sudah penuh.');
    return { id: randomUUID(), name: `Komputer ${character + 1}`, character, ready: true, connected: true, tokenHash: '', isBot: true };
  };
  const makeCode = () => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      let code = '';
      const bytes = randomBytes(6);
      for (const byte of bytes) code += alphabet[byte % alphabet.length];
      if (!rooms.has(code)) return code;
    }
    throw new ClientError('Gagal membuat kode ruang. Coba lagi.');
  };

  io.on('connection', (socket) => {
    const admissionKey = `socket:${socket.id}`;
    let windowStart = Date.now();
    let eventCount = 0;
    socket.use((_event, next) => {
      if (typeof _event[_event.length - 1] !== 'function') return next(new Error('Permintaan perlu konfirmasi.'));
      const current = Date.now();
      if (current - windowStart > 10_000) { windowStart = current; eventCount = 0; }
      eventCount += 1;
      if (eventCount > 80) return next(new Error('Terlalu banyak permintaan. Tunggu sebentar.'));
      next();
    });

    socket.on('room:create', async (data, ack) => {
      try {
        await serial(admissionKey, async () => {
          if (bindings.has(socket.id)) throw new ClientError('Koneksi ini sudah mengendalikan satu kursi.');
          const parsed = createSchema.parse(data);
          const code = makeCode();
          const token = randomBytes(32).toString('base64url');
          const player = makePlayer(parsed.name, parsed.character, token);
          const timestamp = now().toISOString();
          const room: RoomRecord = { code, hostId: player.id, status: 'lobby', players: [player], game: null, requests: {}, createdAt: timestamp, updatedAt: timestamp };
          for (let index = 0; index < (parsed.bots ?? 0); index += 1) room.players.push(makeBot(room.players));
          await store.save(room);
          rooms.set(code, room);
          bindings.set(socket.id, { code, playerId: player.id });
          activeSockets.set(key(code, player.id), socket.id);
          ack({ ...responseFor(room, player.id), session: makeSession(code, player, token) });
        });
      } catch (error) { fail(ack, errorMessage(error), errorCode(error)); }
    });

    socket.on('room:join', async (data, ack) => {
      try {
        await serial(admissionKey, async () => {
          if (bindings.has(socket.id)) throw new ClientError('Koneksi ini sudah mengendalikan satu kursi.');
          const parsed = joinSchema.parse(data);
          await serial(parsed.code, async () => {
            if (bindings.has(socket.id)) throw new ClientError('Koneksi ini sudah mengendalikan satu kursi.');
            const room = rooms.get(parsed.code);
            if (!room) throw new ClientError('Ruang tidak ditemukan.');
            if (room.status !== 'lobby') throw new ClientError('Permainan sudah dimulai.');
            if (room.players.length >= 5) throw new ClientError('Ruang sudah penuh.');
            const token = randomBytes(32).toString('base64url');
            const used = new Set(room.players.map((player) => player.character));
            const character = used.has(parsed.character) ? [0, 1, 2, 3, 4].find((value) => !used.has(value)) : parsed.character;
            if (character === undefined) throw new ClientError('Tidak ada karakter yang tersedia.');
            const player = makePlayer(parsed.name, character, token);
            const next = clone(room); next.players.push(player);
            await commit(next);
            bindings.set(socket.id, { code: next.code, playerId: player.id });
            activeSockets.set(key(next.code, player.id), socket.id);
            ack({ ...responseFor(next, player.id), session: makeSession(next.code, player, token) });
            emitViews(next);
          });
        });
      } catch (error) { fail(ack, errorMessage(error), errorCode(error)); }
    });

    socket.on('room:resume', async (data, ack) => {
      try {
        await serial(admissionKey, async () => {
          const parsed = sessionSchema.parse(data);
          const existing = bindings.get(socket.id);
          if (existing && (existing.code !== parsed.code || existing.playerId !== parsed.playerId)) {
            throw new ClientError('Koneksi ini sudah mengendalikan kursi lain.');
          }
          await serial(parsed.code, async () => {
            const currentBinding = bindings.get(socket.id);
            if (currentBinding && (currentBinding.code !== parsed.code || currentBinding.playerId !== parsed.playerId)) {
              throw new ClientError('Koneksi ini sudah mengendalikan kursi lain.');
            }
            const { room } = validateSession(parsed);
            const next = clone(room);
            const player = next.players.find((candidate) => candidate.id === parsed.playerId)!;
            player.connected = true;
            await commit(next);
            bindSeat(socket, next, player);
            ack(responseFor(next, player.id));
            emitViews(next);
          });
        });
      } catch (error) {
        const code = error instanceof z.ZodError ? 'INVALID_SESSION' : errorCode(error);
        fail(ack, errorMessage(error), code);
      }
    });

    const withSeat = async (ack: (response: ServerResponse) => void, operation: (room: RoomRecord, player: StoredPlayer) => Promise<RoomRecord | null>) => {
      const bound = bindings.get(socket.id);
      if (!bound || activeSockets.get(key(bound.code, bound.playerId)) !== socket.id) return fail(ack, 'Masuk atau kembali ke ruang terlebih dahulu.');
      try {
        await serial(bound.code, async () => {
          const currentBinding = bindings.get(socket.id);
          if (!socket.connected || currentBinding?.code !== bound.code || currentBinding.playerId !== bound.playerId || activeSockets.get(key(bound.code, bound.playerId)) !== socket.id) {
            throw new ClientError('Sesi kursi ini sudah berpindah ke koneksi lain.');
          }
          const room = rooms.get(bound.code);
          const player = room?.players.find((candidate) => candidate.id === bound.playerId);
          if (!room || !player) throw new ClientError('Kursi pemain tidak lagi tersedia.');
          const next = await operation(room, player);
          if (!next) return;
          await commit(next);
          ack(responseFor(next, bound.playerId));
          emitViews(next);
        });
      } catch (error) {
        const current = rooms.get(bound.code);
        const code = errorCode(error);
        const response: ServerResponse & { code?: ResponseCode } = {
          ok: false,
          error: errorMessage(error),
          room: current ? roomView(current, bound.playerId) : undefined,
          ...(code ? { code } : {}),
        };
        ack(response);
      }
    };

    socket.on('room:ready', (data, ack) => withSeat(ack, async (room, player) => {
      if (room.status !== 'lobby' && room.status !== 'finished') throw new ClientError('Status siap hanya dapat diubah sebelum permainan.');
      const parsed = z.object({ ready: z.boolean() }).strict().parse(data);
      const next = clone(room); next.players.find((candidate) => candidate.id === player.id)!.ready = parsed.ready; return next;
    }));

    socket.on('room:start', (data, ack) => withSeat(ack, async (room, player) => {
      if (player.id !== room.hostId) throw new ClientError('Hanya tuan rumah yang dapat memulai permainan.');
      if (room.status !== 'lobby') throw new ClientError('Ruang tidak berada di lobi.');
      if (room.players.length < 2) throw new ClientError('Minimal 2 pemain diperlukan.');
      if (room.players.some((candidate) => !candidate.ready || !candidate.connected)) throw new ClientError('Semua pemain harus terhubung dan siap.');
      const parsed = z.object({ firstPlayerId: z.string().optional() }).strict().parse(data);
      if (parsed.firstPlayerId && !room.players.some((candidate) => candidate.id === parsed.firstPlayerId)) throw new ClientError('Pemain pertama tidak ada di ruang ini.');
      const first = parsed.firstPlayerId ?? room.players[0].id;
      const ordered = [...room.players];
      const firstIndex = ordered.findIndex((candidate) => candidate.id === first);
      const seeds: PlayerSeed[] = [...ordered.slice(firstIndex), ...ordered.slice(0, firstIndex)].map(({ id, name, character }) => ({ id, name, character }));
      const next = clone(room);
      next.game = createGame(seeds, options.rng, {}, { randomizePropertyEconomy: true });
      next.game.matchId = randomUUID();
      next.status = 'playing';
      next.players.forEach((candidate) => { candidate.ready = candidate.isBot === true; });
      return next;
    }));

    socket.on('room:add-bot', (data, ack) => withSeat(ack, async (room, player) => {
      if (player.id !== room.hostId) throw new ClientError('Hanya tuan rumah yang dapat mengatur komputer.');
      if (room.status !== 'lobby') throw new ClientError('Komputer hanya dapat diatur di lobi.');
      const parsed = z.object({ character: characterSchema.optional() }).strict().parse(data ?? {});
      const next = clone(room);
      next.players.push(makeBot(next.players, parsed.character));
      return next;
    }));

    socket.on('room:remove-bot', (data, ack) => withSeat(ack, async (room, player) => {
      if (player.id !== room.hostId) throw new ClientError('Hanya tuan rumah yang dapat mengatur komputer.');
      if (room.status !== 'lobby') throw new ClientError('Komputer hanya dapat diatur di lobi.');
      const parsed = z.object({ playerId: z.string().min(1).max(80) }).strict().parse(data);
      if (!room.players.some((candidate) => candidate.id === parsed.playerId && candidate.isBot)) throw new ClientError('Hanya kursi komputer yang dapat dihapus.');
      const next = clone(room);
      next.players = next.players.filter((candidate) => candidate.id !== parsed.playerId);
      return next;
    }));

    socket.on('game:action', (data, ack) => withSeat(ack, async (room, player) => {
      const command = commandSchema.parse(data) as CommandEnvelope;
      const fingerprint = bodyHash(command);
      const processed = room.requests[command.requestId];
      if (processed) {
        if (processed.bodyHash !== fingerprint) throw new ClientError('ID permintaan sudah dipakai untuk perintah lain.');
        ack(responseFor(room, player.id));
        return null;
      }
      if (!room.game || room.status !== 'playing') throw new ClientError('Tidak ada permainan yang sedang berjalan.');
      if (command.version !== room.game.version) throw new ClientError(`Versi permainan kedaluwarsa. Gunakan versi ${room.game.version}.`);
      const next = clone(room);
      next.game = applyAction(room.game, player.id, command.action as GameAction, options.rng, now().getTime());
      next.status = next.game.status === 'finished' ? 'finished' : 'playing';
      next.requests[command.requestId] = { bodyHash: fingerprint, ok: true, version: next.game.version };
      return next;
    }));

    socket.on('room:leave', (ack) => {
      const leaveAck = (response: ServerResponse) => {
        if (response.ok) {
          const bound = bindings.get(socket.id);
          if (bound) activeSockets.delete(key(bound.code, bound.playerId));
          bindings.delete(socket.id);
          ack({ ok: true });
          return;
        }
        ack(response);
      };
      void withSeat(leaveAck, async (room, player) => {
        const next = removePlayer(room, player.id);
        if (!next.players.some((candidate) => !candidate.isBot)) {
          await removeRoomWithoutClosure(next);
          leaveAck({ ok: true });
          return null;
        }
        return next;
      });
    });

    socket.on('room:rematch', (ack) => withSeat(ack, async (room, player) => {
      if (player.id !== room.hostId) throw new ClientError('Hanya tuan rumah yang dapat membuka meja lagi.');
      if (room.status !== 'finished') throw new ClientError('Permainan belum selesai.');
      const next = clone(room);
      next.players = next.players.filter((candidate) => candidate.connected);
      next.status = 'lobby';
      next.game = null;
      next.requests = {};
      next.players.forEach((candidate) => { candidate.ready = candidate.isBot === true; });
      return next;
    }));

    socket.on('room:abandon', (ack) => withSeat(ack, async (room, player) => {
      if (player.id !== room.hostId) throw new ClientError('Hanya tuan rumah yang dapat mengakhiri ruang.');
      const closed = await closeRoom(room, 'host_closed', socket.id);
      ack({ ok: true, closed });
      return null;
    }));

    socket.on('disconnect', () => {
      const bound = bindings.get(socket.id); bindings.delete(socket.id);
      if (!bound || activeSockets.get(key(bound.code, bound.playerId)) !== socket.id) return;
      activeSockets.delete(key(bound.code, bound.playerId));
      void serial(bound.code, async () => {
        const room = rooms.get(bound.code); if (!room) return;
        if (activeSockets.has(key(bound.code, bound.playerId))) return;
        const next = clone(room);
        const player = next.players.find((candidate) => candidate.id === bound.playerId); if (!player) return;
        player.connected = false;
        try { await commit(next); emitViews(next); } catch { /* retain last committed state */ }
        if (next.hostId === player.id) scheduleHostExpiry(next.code, player.id);
      });
    });
  });

  return {
    app, httpServer, io,
    listen: (port = 0, host = '127.0.0.1') => new Promise<number>((resolveListen, reject) => {
      httpServer.once('error', reject);
      httpServer.listen(port, host, () => {
        httpServer.off('error', reject);
        const address = httpServer.address();
        resolveListen(typeof address === 'object' && address ? address.port : port);
      });
    }),
    close: async () => {
      closing = true;
      for (const code of hostTimers.keys()) clearHostTimer(code);
      for (const code of botTimers.keys()) clearBotTimer(code);
      for (const code of quizTimers.keys()) clearQuizTimer(code);
      await new Promise<void>((resolveClose) => io.close(() => resolveClose()));
      if (httpServer.listening) await new Promise<void>((resolveClose, reject) => httpServer.close((error) => error ? reject(error) : resolveClose()));
      await Promise.allSettled([...queues.values()]);
      await store.close();
    },
  };
}
