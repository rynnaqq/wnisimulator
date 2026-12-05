import { normalizeUsername } from '../../accounts/src/identity.ts';
import { getSpectatorGameView } from '../../game/src/index.ts';
import type { GameState } from '../../game/src/types.ts';
import type { CloudPlayer, CloudRoom } from '../../cloud/src/types.ts';
import type { LobbyPlayer } from '../../protocol/src/index.ts';
import type { SocialCommand, SocialEvent, SocialResponse, SocialUser, SpectatorView } from './types.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REQUEST_ID = /^[A-Za-z0-9._:-]{1,100}$/;
const MATCH_ID = /^[A-Za-z0-9._:-]{1,100}$/;
const ROOM_CODE = /^[A-Z0-9]{6}$/;
const PRESENCE_TTL_MS = 90_000;
const EVENTS = new Set<SocialEvent>([
  'state', 'friend_request', 'friend_respond', 'friend_remove',
  'room_invite', 'invite_dismiss', 'chat_send', 'spectate',
]);

export interface SocialRpcClient {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{
    data: unknown;
    error: { code?: string; message?: string } | null;
  }>;
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function only(value: Record<string, unknown>, fields: readonly string[]): boolean {
  return Object.keys(value).every((key) => fields.includes(key));
}

function roomCode(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toUpperCase();
  return ROOM_CODE.test(normalized) ? normalized : null;
}

function parsePayload(event: SocialEvent, input: unknown): Record<string, unknown> | null {
  const payload = input === undefined ? {} : input;
  if (!object(payload)) return null;
  const room = roomCode(payload.roomCode);
  if (room === null) return null;
  const withRoom = (base: Record<string, unknown>) => room === undefined ? base : { ...base, roomCode: room };

  switch (event) {
    case 'state':
      return only(payload, ['roomCode']) ? withRoom({}) : null;
    case 'friend_request': {
      if (!only(payload, ['username', 'roomCode']) || typeof payload.username !== 'string') return null;
      const username = normalizeUsername(payload.username);
      return username ? withRoom({ username }) : null;
    }
    case 'friend_respond':
      return only(payload, ['friendId', 'accept', 'roomCode']) &&
          typeof payload.friendId === 'string' && UUID.test(payload.friendId) &&
          typeof payload.accept === 'boolean'
        ? withRoom({ friendId: payload.friendId, accept: payload.accept }) : null;
    case 'friend_remove':
      return only(payload, ['friendId', 'roomCode']) &&
          typeof payload.friendId === 'string' && UUID.test(payload.friendId)
        ? withRoom({ friendId: payload.friendId }) : null;
    case 'room_invite':
      return only(payload, ['friendId', 'roomCode']) && room !== undefined &&
          typeof payload.friendId === 'string' && UUID.test(payload.friendId)
        ? { friendId: payload.friendId, roomCode: room } : null;
    case 'invite_dismiss':
      return only(payload, ['inviteId', 'roomCode']) &&
          typeof payload.inviteId === 'string' && UUID.test(payload.inviteId)
        ? withRoom({ inviteId: payload.inviteId }) : null;
    case 'chat_send': {
      if (!only(payload, ['roomCode', 'body']) || room === undefined || typeof payload.body !== 'string') return null;
      const body = payload.body.trim();
      return body.length >= 1 && [...body].length <= 500 ? { roomCode: room, body } : null;
    }
    case 'spectate': {
      if (!only(payload, ['friendId', 'matchId']) || typeof payload.friendId !== 'string' || !UUID.test(payload.friendId)) return null;
      if (payload.matchId !== undefined && (typeof payload.matchId !== 'string' || !MATCH_ID.test(payload.matchId))) return null;
      return payload.matchId === undefined
        ? { friendId: payload.friendId }
        : { friendId: payload.friendId, matchId: payload.matchId };
    }
  }
}

function parseCommand(input: unknown): SocialCommand | null {
  if (!object(input) || !only(input, ['requestId', 'event', 'payload']) ||
      typeof input.requestId !== 'string' || !REQUEST_ID.test(input.requestId) ||
      typeof input.event !== 'string' || !EVENTS.has(input.event as SocialEvent)) return null;
  const event = input.event as SocialEvent;
  const payload = parsePayload(event, input.payload);
  return payload ? { requestId: input.requestId, event, payload } : null;
}

function response(value: unknown): SocialResponse {
  if (!object(value) || typeof value.ok !== 'boolean') throw new Error('Invalid social RPC response');
  if (value.ok) {
    if (!object(value.state) || !Array.isArray(value.state.friends) ||
        !Array.isArray(value.state.incoming) || !Array.isArray(value.state.outgoing) ||
        !Array.isArray(value.state.invites) || !Array.isArray(value.state.messages)) {
      throw new Error('Invalid social state');
    }
  } else if (typeof value.error !== 'string' ||
      !['VALIDATION', 'INVALID_SESSION', 'RATE_LIMITED', 'RETRYABLE'].includes(String(value.code))) {
    throw new Error('Invalid social error');
  }
  return value as unknown as SocialResponse;
}

function socialUser(value: unknown): value is SocialUser {
  return object(value) && typeof value.id === 'string' && UUID.test(value.id) &&
    typeof value.username === 'string' && value.username.length > 0;
}

function lobbyPlayer(player: CloudPlayer, now: number): LobbyPlayer {
  return {
    id: player.id,
    name: player.name,
    character: player.character,
    ready: player.ready,
    connected: player.isBot === true || now - player.lastSeenAt <= PRESENCE_TTL_MS,
    ...(player.isBot === true ? { isBot: true } : {}),
    ...(!player.isBot && player.isAdmin === true && player.showAdminBadge !== false ? { isAdmin: true } : {}),
  };
}

function spectatorResponse(value: unknown): SocialResponse {
  if (!object(value) || typeof value.ok !== 'boolean') throw new Error('Invalid spectator RPC response');
  if (!value.ok) {
    if (typeof value.error !== 'string' || !['VALIDATION', 'INVALID_SESSION', 'RETRYABLE'].includes(String(value.code))) {
      throw new Error('Invalid spectator RPC error');
    }
    return value as unknown as SocialResponse;
  }
  if (value.record === null) return { ok: true, spectator: null };
  if (!object(value.record) || !socialUser(value.friend)) throw new Error('Invalid spectator RPC response');

  const record = value.record as unknown as CloudRoom;
  if (!Number.isSafeInteger(record.revision) || record.revision < 1 || !Number.isFinite(record.createdAt) ||
      !Array.isArray(record.players) || !object(record.game)) {
    throw new Error('Invalid spectator room record');
  }
  for (const player of record.players) {
    if (!object(player) || typeof player.id !== 'string' || typeof player.name !== 'string' ||
        !Number.isInteger(player.character) || typeof player.ready !== 'boolean' || !Number.isFinite(player.lastSeenAt) ||
        (player.isBot !== undefined && typeof player.isBot !== 'boolean') ||
        (player.isAdmin !== undefined && typeof player.isAdmin !== 'boolean') ||
        (player.showAdminBadge !== undefined && typeof player.showAdminBadge !== 'boolean')) {
      throw new Error('Invalid spectator player record');
    }
  }

  const game = record.game as GameState;
  const matchId = typeof game.matchId === 'string' && game.matchId.length > 0
    ? game.matchId
    : String(record.createdAt);
  const spectator: SpectatorView = {
    friend: value.friend,
    matchId,
    revision: record.revision,
    players: record.players.map((player) => lobbyPlayer(player, Date.now())),
    game: getSpectatorGameView(game),
  };
  return { ok: true, spectator };
}

export function createSocialService(client: SocialRpcClient) {
  return {
    async execute(actor: string, sessionId: string, input: unknown): Promise<SocialResponse> {
      if (!UUID.test(actor) || !UUID.test(sessionId)) {
        return { ok: false, code: 'INVALID_SESSION', error: 'Sesi login tidak valid.' };
      }
      const command = parseCommand(input);
      if (!command) return { ok: false, code: 'VALIDATION', error: 'Perintah sosial tidak valid.' };

      if (command.event === 'spectate') {
        const { data, error } = await client.rpc('wni_spectate_friend', {
          p_actor: actor,
          p_session_id: sessionId,
          p_friend_id: command.payload!.friendId,
          p_match_id: command.payload!.matchId ?? null,
        });
        if (error) throw new Error('Spectator database operation failed');
        return spectatorResponse(data);
      }

      const { data, error } = await client.rpc('wni_social_execute', {
        p_actor: actor,
        p_session_id: sessionId,
        p_request_id: command.requestId,
        p_event: command.event,
        p_payload: command.payload ?? {},
      });
      if (error) throw new Error('Social database operation failed');
      return response(data);
    },
  };
}

