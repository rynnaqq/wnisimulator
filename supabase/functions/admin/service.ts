import type { Card } from '../../../packages/game/src/types.ts';
import type { AdminResponse, BroadcastTone, CardCopy } from '../../../packages/admin/src/types.ts';
import type { AdminRpcResult, AdminRpcStatus, AdminStore } from './store.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROOM_CODE = /^[A-Z0-9]{6}$/;
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/u;
const COPY_KEYS = ['title', 'text', 'tag', 'icon', 'sourceNote'] as const;
const BROADCAST_TONES: readonly BroadcastTone[] = ['info', 'highlight', 'warning'];

export interface AdminServiceResult {
  response: AdminResponse;
  status: number;
}

export interface AdminService {
  execute(actor: string, sessionId: string, command: unknown): Promise<AdminServiceResult>;
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(code: NonNullable<AdminResponse['code']>, error: string, status: number): AdminServiceResult {
  return { response: { ok: false, code, error }, status };
}

function keys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function rpcResult(value: AdminRpcResult): AdminServiceResult {
  if (value.status === 'ok') {
    if (value.dashboard) return { response: { ok: true, dashboard: value.dashboard }, status: 200 };
    if (value.cardOverride) return { response: { ok: true, cardOverride: value.cardOverride }, status: 200 };
    if (value.broadcast) return { response: { ok: true, broadcast: value.broadcast }, status: 200 };
    if (value.broadcasts) return { response: { ok: true, broadcasts: value.broadcasts }, status: 200 };
    return { response: { ok: true }, status: 200 };
  }
  return rpcFailure(value.status);
}

function rpcFailure(status: AdminRpcStatus): AdminServiceResult {
  switch (status) {
    case 'invalid_session': return fail('INVALID_SESSION', 'Sesi akun sudah berakhir. Masuk lagi.', 401);
    case 'forbidden': return fail('FORBIDDEN', 'Akses admin diperlukan.', 403);
    case 'validation': return fail('VALIDATION', 'Perintah admin tidak valid.', 400);
    case 'conflict': return fail('CONFLICT', 'Data telah berubah. Muat ulang lalu coba lagi.', 409);
    case 'limited': return fail('RETRYABLE', 'Terlalu banyak permintaan. Coba lagi sebentar.', 429);
    default: return fail('RETRYABLE', 'Layanan admin sedang sibuk. Coba lagi.', 500);
  }
}

function page(value: unknown): number | null {
  return value === undefined ? 1 : Number.isSafeInteger(value) && Number(value) >= 1 && Number(value) <= 100_000 ? Number(value) : null;
}

function query(value: unknown): string | null {
  if (value === undefined) return '';
  return typeof value === 'string' && value.length <= 64 && !CONTROL.test(value) ? value : null;
}

function revision(value: unknown): number | null {
  return Number.isSafeInteger(value) && Number(value) >= 0 ? Number(value) : null;
}

function copy(value: unknown, icons: ReadonlySet<string>): CardCopy | null {
  if (!object(value) || Object.keys(value).length !== COPY_KEYS.length || !keys(value, COPY_KEYS)) return null;
  const limits: Record<(typeof COPY_KEYS)[number], number> = { title: 100, text: 1200, tag: 60, icon: 120, sourceNote: 600 };
  for (const key of COPY_KEYS) {
    const field = value[key];
    if (typeof field !== 'string' || (key !== 'sourceNote' && field.trim().length === 0) || field.length > limits[key]) return null;
    const checked = key === 'text' || key === 'sourceNote' ? field.replace(/[\n\r\t]/g, '') : field;
    if (CONTROL.test(checked)) return null;
  }
  if (!icons.has(value.icon as string)) return null;
  return value as unknown as CardCopy;
}

export function createAdminService(store: AdminStore, cards: readonly Card[]): AdminService {
  const cardIds = new Set(cards.map((card) => card.id));
  const icons = new Set(cards.map((card) => card.icon));

  return {
    async execute(actor, sessionId, command) {
      if (!UUID.test(actor) || !UUID.test(sessionId)) return fail('INVALID_SESSION', 'Sesi login tidak valid.', 401);
      if (!object(command) || typeof command.action !== 'string') return fail('VALIDATION', 'Perintah admin tidak valid.', 400);

      const access = await store.access(actor, sessionId);
      if (!access) return fail('INVALID_SESSION', 'Sesi akun sudah berakhir. Masuk lagi.', 401);
      const requireAdmin = command.action !== 'me';
      if (requireAdmin && (!access.isAdmin || access.suspended)) return fail('FORBIDDEN', 'Akses admin diperlukan.', 403);

      const mutation = ['set-suspended', 'close-room', 'save-card', 'reset-card', 'badge-visibility', 'send-broadcast', 'cancel-broadcast'].includes(command.action);
      const limited = await store.rateLimit(actor, sessionId, mutation, requireAdmin);
      if (limited !== 'ok') return rpcFailure(limited);

      if (command.action === 'me') {
        if (!keys(command, ['action'])) return fail('VALIDATION', 'Perintah admin tidak valid.', 400);
        return { response: { ok: true, access, cardCopies: await store.cardCopies() }, status: 200 };
      }

      if (command.action === 'badge-visibility') {
        if (!keys(command, ['action', 'showAdminBadge']) || typeof command.showAdminBadge !== 'boolean') {
          return fail('VALIDATION', 'Pilihan badge admin tidak valid.', 400);
        }
        const updated = await store.setBadgeVisibility(actor, sessionId, command.showAdminBadge);
        if (updated.status !== 'ok') return rpcFailure(updated.status);
        if (!updated.access) return fail('RETRYABLE', 'Layanan admin sedang sibuk. Coba lagi.', 500);
        return { response: { ok: true, access: updated.access, cardCopies: await store.cardCopies() }, status: 200 };
      }

      if (command.action === 'dashboard') {
        if (!keys(command, ['action', 'userQuery', 'roomQuery', 'usersPage', 'roomsPage'])) return fail('VALIDATION', 'Perintah admin tidak valid.', 400);
        const userQuery = query(command.userQuery);
        const roomQuery = query(command.roomQuery);
        const usersPage = page(command.usersPage);
        const roomsPage = page(command.roomsPage);
        if (userQuery === null || roomQuery === null || usersPage === null || roomsPage === null) return fail('VALIDATION', 'Filter dashboard tidak valid.', 400);
        return rpcResult(await store.dashboard(actor, sessionId, userQuery, roomQuery, usersPage, roomsPage));
      }

      if (command.action === 'set-suspended') {
        if (!keys(command, ['action', 'userId', 'suspended']) || typeof command.userId !== 'string' || !UUID.test(command.userId) || typeof command.suspended !== 'boolean') {
          return fail('VALIDATION', 'Perubahan akun tidak valid.', 400);
        }
        return rpcResult(await store.setSuspended(actor, sessionId, command.userId, command.suspended));
      }

      if (command.action === 'close-room') {
        const expected = revision(command.revision);
        if (!keys(command, ['action', 'code', 'revision']) || typeof command.code !== 'string' || !ROOM_CODE.test(command.code) || expected === null || expected < 1) {
          return fail('VALIDATION', 'Perintah penutupan ruang tidak valid.', 400);
        }
        return rpcResult(await store.closeRoom(actor, sessionId, command.code, expected));
      }

      if (command.action === 'save-card') {
        const expected = revision(command.revision);
        const validated = copy(command.copy, icons);
        if (!keys(command, ['action', 'cardId', 'copy', 'revision']) || typeof command.cardId !== 'string' || !cardIds.has(command.cardId) || expected === null || !validated) {
          return fail('VALIDATION', 'Salinan kartu tidak valid.', 400);
        }
        return rpcResult(await store.saveCard(actor, sessionId, command.cardId, validated, expected));
      }

      if (command.action === 'reset-card') {
        const expected = revision(command.revision);
        if (!keys(command, ['action', 'cardId', 'revision']) || typeof command.cardId !== 'string' || !cardIds.has(command.cardId) || expected === null) {
          return fail('VALIDATION', 'Reset kartu tidak valid.', 400);
        }
        return rpcResult(await store.saveCard(actor, sessionId, command.cardId, null, expected));
      }

      if (command.action === 'list-broadcasts') {
        if (!keys(command, ['action'])) return fail('VALIDATION', 'Perintah admin tidak valid.', 400);
        return rpcResult(await store.listBroadcasts(actor, sessionId));
      }

      if (command.action === 'send-broadcast') {
        if (!keys(command, ['action', 'title', 'message', 'tone', 'durationMinutes'])) {
          return fail('VALIDATION', 'Data pengumuman tidak valid.', 400);
        }
        const rawTitle = typeof command.title === 'string' ? command.title.trim() : '';
        const rawMessage = typeof command.message === 'string' ? command.message.trim() : '';
        const tone: BroadcastTone | null = command.tone === undefined
          ? 'info'
          : typeof command.tone === 'string' && (BROADCAST_TONES as readonly string[]).includes(command.tone)
            ? (command.tone as BroadcastTone)
            : null;
        const duration = command.durationMinutes === undefined
          ? 30
          : Number.isSafeInteger(command.durationMinutes) && Number(command.durationMinutes) >= 1 && Number(command.durationMinutes) <= 1440
            ? Number(command.durationMinutes)
            : null;
        if (
          rawTitle.length < 1 || rawTitle.length > 90 || CONTROL.test(rawTitle)
          || rawMessage.length < 1 || rawMessage.length > 600 || CONTROL.test(rawMessage.replace(/[\n\r\t]/g, ''))
          || !tone || duration === null
        ) {
          return fail('VALIDATION', 'Judul, isi, gaya, atau masa tampil pengumuman tidak valid.', 400);
        }
        return rpcResult(await store.sendBroadcast(actor, sessionId, rawTitle, rawMessage, tone, duration));
      }

      if (command.action === 'cancel-broadcast') {
        if (!keys(command, ['action', 'id']) || !Number.isSafeInteger(command.id) || Number(command.id) < 1) {
          return fail('VALIDATION', 'ID pengumuman tidak valid.', 400);
        }
        return rpcResult(await store.cancelBroadcast(actor, sessionId, Number(command.id)));
      }

      return fail('VALIDATION', 'Aksi admin tidak dikenal.', 400);
    },
  };
}
