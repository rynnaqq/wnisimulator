import type { SocialCommand, SocialEvent, SocialResponse, SocialState, SocialUser, SpectatorView } from '../../../packages/social/src/types';
import { supabase } from './supabase';

export class SocialRequestError extends Error {}

const responseCodes = new Set(['VALIDATION', 'INVALID_SESSION', 'RATE_LIMITED', 'RETRYABLE']);

function isUser(value: unknown): value is SocialUser {
  if (!value || typeof value !== 'object') return false;
  const user = value as Record<string, unknown>;
  return typeof user.id === 'string' && user.id.length > 0
    && typeof user.username === 'string' && user.username.length > 0;
}

function isState(value: unknown): value is SocialState {
  if (!value || typeof value !== 'object') return false;
  const state = value as Record<string, unknown>;
  if (!Array.isArray(state.friends) || !state.friends.every(value => isUser(value) && ((value as { playing?: unknown }).playing === undefined || typeof (value as { playing?: unknown }).playing === 'boolean'))
    || !Array.isArray(state.incoming) || !state.incoming.every(isUser)
    || !Array.isArray(state.outgoing) || !state.outgoing.every(isUser)
    || !Array.isArray(state.invites) || !Array.isArray(state.messages)) return false;
  if (!state.invites.every(value => {
    if (!value || typeof value !== 'object') return false;
    const invite = value as Record<string, unknown>;
    return typeof invite.id === 'string' && typeof invite.roomCode === 'string'
      && typeof invite.expiresAt === 'number' && Number.isFinite(invite.expiresAt)
      && isUser(invite.from);
  })) return false;
  return state.messages.every(value => {
    if (!value || typeof value !== 'object') return false;
    const message = value as Record<string, unknown>;
    return typeof message.id === 'string' && typeof message.body === 'string'
      && typeof message.createdAt === 'number' && Number.isFinite(message.createdAt)
      && isUser(message.sender);
  });
}

function isSpectatorView(value: unknown): value is SpectatorView {
  if (!value || typeof value !== 'object') return false;
  const view = value as Record<string, unknown>;
  if (!isUser(view.friend) || typeof view.matchId !== 'string' || !view.matchId
    || !Number.isSafeInteger(view.revision) || (view.revision as number) < 0
    || !Array.isArray(view.players) || !view.players.every(player => isUser({ id: player?.id, username: player?.name }) && Number.isInteger(player.character))
    || !view.game || typeof view.game !== 'object') return false;
  const game = view.game as Record<string, unknown>;
  return (game.status === 'playing' || game.status === 'finished') && Number.isSafeInteger(game.version)
    && Array.isArray(game.players) && game.players.length >= 2
    && game.players.every(player => typeof player?.id === 'string' && typeof player.name === 'string' && Number.isFinite(player.cash) && Number.isInteger(player.position))
    && Number.isInteger(game.turnIndex) && Number.isInteger(game.turn) && Number.isInteger(game.round)
    && Array.isArray(game.dice) && Array.isArray(game.log) && Array.isArray(game.ownHand) && game.ownHand.length === 0
    && Boolean(game.properties && typeof game.properties === 'object')
    && Boolean(game.decision && typeof game.decision === 'object' && Array.isArray((game.decision as Record<string, unknown>).options));
}

/** Accept only the documented social protocol; platform error bodies are never trusted as UI copy. */
export function validateSocialResponse(value: unknown): SocialResponse | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.ok !== 'boolean') return null;
  if (candidate.ok) {
    if (candidate.state !== undefined && !isState(candidate.state)) return null;
    if (candidate.spectator !== undefined && candidate.spectator !== null && !isSpectatorView(candidate.spectator)) return null;
    return { ok: true, ...(candidate.state ? { state: candidate.state } : {}), ...(candidate.spectator !== undefined ? { spectator: candidate.spectator } : {}) };
  }
  const code = typeof candidate.code === 'string' && responseCodes.has(candidate.code)
    ? candidate.code as SocialResponse['code']
    : undefined;
  return { ok: false, ...(code ? { code } : {}) };
}

export function socialFailureMessage(event: SocialEvent, response?: SocialResponse): string {
  if (response?.code === 'INVALID_SESSION') return 'Sesi akun perlu diperbarui. Keluar akun lalu masuk kembali.';
  if (response?.code === 'RATE_LIMITED') return 'Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.';
  if (response?.code === 'RETRYABLE') return 'Layanan sosial sedang sibuk. Coba lagi dalam beberapa saat.';
  if (response?.code === 'VALIDATION') {
    if (event === 'friend_request') return 'Username belum valid atau akun itu tidak dapat menerima permintaan.';
    if (event === 'room_invite') return 'Undangan room belum dapat dikirim. Pastikan room masih terbuka.';
    if (event === 'chat_send') return 'Pesan harus berisi 1–500 karakter.';
    return 'Permintaan ini sudah tidak berlaku. Muat ulang daftar lalu coba lagi.';
  }
  return event === 'state'
    ? 'Daftar teman belum dapat diperbarui. Kami akan mencoba lagi otomatis.'
    : event === 'spectate' ? 'Siaran belum tersambung. Periksa koneksi lalu coba lagi.'
    : 'Tindakan sosial belum berhasil. Coba lagi dalam beberapa saat.';
}

export async function invokeSocial(event: SocialEvent, payload?: Record<string, unknown>): Promise<SocialResponse> {
  if (!supabase) throw new SocialRequestError('Fitur teman hanya tersedia setelah masuk ke akun online.');
  const body: SocialCommand = {
    requestId: crypto.randomUUID(),
    event,
    ...(payload ? { payload } : {}),
  };
  let data: unknown = null;
  let error: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await supabase.functions.invoke<unknown>('social', { body, timeout: 12_000 });
      data = result.data;
      error = result.error;
    } catch (failure) {
      error = failure;
    }
    const context = (error as { context?: unknown } | null)?.context;
    // A controlled HTTP response is final. Only an uncertain transport failure
    // gets one retry, using this same body and requestId for server idempotency.
    if (!error || context instanceof Response || attempt === 1) break;
  }
  if (error) {
    const context = (error as { context?: unknown }).context;
    if (context instanceof Response) {
      try {
        const parsed = validateSocialResponse(await context.json());
        if (parsed) return parsed;
      } catch { /* A non-JSON platform response uses the safe fallback below. */ }
      if (context.status === 401) return { ok: false, code: 'INVALID_SESSION' };
      if (context.status === 429) return { ok: false, code: 'RATE_LIMITED' };
    }
    throw new SocialRequestError('Layanan sosial belum menjawab. Periksa koneksi lalu coba lagi.');
  }
  const response = validateSocialResponse(data);
  if (!response) throw new SocialRequestError('Jawaban layanan sosial belum lengkap. Coba muat ulang.');
  return response;
}
