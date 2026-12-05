import { describe, expect, it, vi } from 'vitest';
import { CARDS } from '../../packages/content/src/index.ts';
import { createAdminService } from '../../supabase/functions/admin/service.ts';
import { handleAdminRequest, MAX_ADMIN_BYTES } from '../../supabase/functions/admin/http.ts';

const ACTOR = '10000000-0000-4000-8000-000000000001';
const SESSION = 'a0000000-0000-4000-8000-000000000001';

function request(body: unknown): Request {
  return new Request('https://example.test/functions/v1/admin', { method: 'POST', body: JSON.stringify(body) });
}

function store(overrides: Record<string, unknown> = {}) {
  return {
    access: vi.fn().mockResolvedValue({ isAdmin: true, suspended: false, showAdminBadge: true }),
    cardCopies: vi.fn().mockResolvedValue({}),
    rateLimit: vi.fn().mockResolvedValue('ok'),
    dashboard: vi.fn().mockResolvedValue({ status: 'ok', dashboard: {} }),
    setSuspended: vi.fn().mockResolvedValue({ status: 'ok' }),
    closeRoom: vi.fn().mockResolvedValue({ status: 'ok' }),
    saveCard: vi.fn().mockResolvedValue({ status: 'ok', cardOverride: { cardId: 'arisan', copy: null, revision: 1, updatedAt: 1 } }),
    setBadgeVisibility: vi.fn().mockResolvedValue({ status: 'ok', access: { isAdmin: true, suspended: false, showAdminBadge: false } }),
    listBroadcasts: vi.fn().mockResolvedValue({ status: 'ok', broadcasts: [] }),
    sendBroadcast: vi.fn().mockResolvedValue({
      status: 'ok',
      broadcast: {
        id: 1,
        title: 'Pengumuman',
        message: 'Isi pesan',
        tone: 'highlight',
        senderName: 'Admin_Asli',
        createdAt: 1000,
        expiresAt: 2000,
        cancelledAt: null,
      },
    }),
    cancelBroadcast: vi.fn().mockResolvedValue({
      status: 'ok',
      broadcast: {
        id: 1,
        title: 'Pengumuman',
        message: 'Isi pesan',
        tone: 'highlight',
        senderName: 'Admin_Asli',
        createdAt: 1000,
        expiresAt: 2000,
        cancelledAt: 1500,
      },
    }),
    ...overrides,
  };
}

describe('admin Edge API', () => {
  it('rejects missing verified claims and oversized bodies', async () => {
    const service = createAdminService(store(), CARDS);
    expect((await handleAdminRequest(request({ action: 'me' }), { actor: null, sessionId: SESSION, service })).status).toBe(401);
    const large = new Request('https://example.test', { method: 'POST', body: 'x'.repeat(MAX_ADMIN_BYTES + 1) });
    expect((await handleAdminRequest(large, { actor: ACTOR, sessionId: SESSION, service })).status).toBe(413);
  });

  it('lets a managed player read access and published copies but forbids admin reads', async () => {
    const mock = store({ access: vi.fn().mockResolvedValue({ isAdmin: false, suspended: false, showAdminBadge: true }) });
    const service = createAdminService(mock, CARDS);
    const me = await handleAdminRequest(request({ action: 'me' }), { actor: ACTOR, sessionId: SESSION, service });
    expect(await me.json()).toEqual({ ok: true, access: { isAdmin: false, suspended: false, showAdminBadge: true }, cardCopies: {} });
    const dashboard = await handleAdminRequest(request({ action: 'dashboard' }), { actor: ACTOR, sessionId: SESSION, service });
    expect(dashboard.status).toBe(403);
  });

  it('changes only the verified admin badge preference with a strict boolean payload', async () => {
    const mock = store();
    const service = createAdminService(mock, CARDS);
    const response = await handleAdminRequest(request({ action: 'badge-visibility', showAdminBadge: false }), { actor: ACTOR, sessionId: SESSION, service });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      access: { isAdmin: true, suspended: false, showAdminBadge: false },
      cardCopies: {},
    });
    expect(mock.setBadgeVisibility).toHaveBeenCalledWith(ACTOR, SESSION, false);

    for (const command of [
      { action: 'badge-visibility' },
      { action: 'badge-visibility', showAdminBadge: 'false' },
      { action: 'badge-visibility', showAdminBadge: false, userId: ACTOR },
    ]) {
      expect((await handleAdminRequest(request(command), { actor: ACTOR, sessionId: SESSION, service })).status).toBe(400);
    }
  });

  it('rejects unknown cards, extra fields, controls, empty values, and invalid icons before RPC', async () => {
    const mock = store();
    const service = createAdminService(mock, CARDS);
    const base = { title: 'Judul', text: 'Isi', tag: 'Tag', icon: CARDS[0].icon, sourceNote: 'Catatan' };
    const bad = [
      { cardId: 'missing', copy: base },
      { cardId: CARDS[0].id, copy: { ...base, effects: [] } },
      { cardId: CARDS[0].id, copy: { ...base, title: 'buruk\u0000' } },
      { cardId: CARDS[0].id, copy: { ...base, text: '' } },
      { cardId: CARDS[0].id, copy: { ...base, icon: 'not-a-base-icon' } },
    ];
    for (const entry of bad) {
      const response = await handleAdminRequest(request({ action: 'save-card', ...entry, revision: 0 }), { actor: ACTOR, sessionId: SESSION, service });
      expect(response.status).toBe(400);
    }
    expect(mock.saveCard).not.toHaveBeenCalled();
  });

  it('uses fixed pagination and literal bounded queries', async () => {
    const mock = store();
    const service = createAdminService(mock, CARDS);
    expect((await handleAdminRequest(request({ action: 'dashboard', usersPage: 0 }), { actor: ACTOR, sessionId: SESSION, service })).status).toBe(400);
    expect((await handleAdminRequest(request({ action: 'dashboard', userQuery: 'x'.repeat(65) }), { actor: ACTOR, sessionId: SESSION, service })).status).toBe(400);
    const response = await handleAdminRequest(request({ action: 'dashboard', userQuery: '%_literal', usersPage: 2 }), { actor: ACTOR, sessionId: SESSION, service });
    expect(response.status).toBe(200);
    expect(mock.dashboard).toHaveBeenCalledWith(ACTOR, SESSION, '%_literal', '', 2, 1);
  });

  it('maps live SQL role revocation and stale CAS to safe responses', async () => {
    const forbidden = createAdminService(store({ dashboard: vi.fn().mockResolvedValue({ status: 'forbidden' }) }), CARDS);
    expect((await handleAdminRequest(request({ action: 'dashboard' }), { actor: ACTOR, sessionId: SESSION, service: forbidden })).status).toBe(403);
    const conflict = createAdminService(store({ closeRoom: vi.fn().mockResolvedValue({ status: 'conflict' }) }), CARDS);
    const response = await handleAdminRequest(request({ action: 'close-room', code: 'ABC123', revision: 1 }), { actor: ACTOR, sessionId: SESSION, service: conflict });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ ok: false, code: 'CONFLICT', error: 'Data telah berubah. Muat ulang lalu coba lagi.' });
  });

  it('validates broadcast commands and restricts them strictly to verified admins', async () => {
    const playerMock = store({ access: vi.fn().mockResolvedValue({ isAdmin: false, suspended: false, showAdminBadge: true }) });
    const playerService = createAdminService(playerMock, CARDS);
    for (const command of [
      { action: 'list-broadcasts' },
      { action: 'send-broadcast', title: 'Hai', message: 'Pesan', tone: 'info', durationMinutes: 15 },
      { action: 'cancel-broadcast', id: 1 },
    ]) {
      expect((await handleAdminRequest(request(command), { actor: ACTOR, sessionId: SESSION, service: playerService })).status).toBe(403);
    }

    const mock = store();
    const service = createAdminService(mock, CARDS);
    for (const bad of [
      { action: 'send-broadcast', title: '', message: 'Isi', tone: 'info', durationMinutes: 15 },
      { action: 'send-broadcast', title: 'x'.repeat(91), message: 'Isi', tone: 'info', durationMinutes: 15 },
      { action: 'send-broadcast', title: 'Judul\u0000', message: 'Isi', tone: 'info', durationMinutes: 15 },
      { action: 'send-broadcast', title: 'Judul', message: '   ', tone: 'info', durationMinutes: 15 },
      { action: 'send-broadcast', title: 'Judul', message: 'Isi', tone: 'urgent', durationMinutes: 15 },
      { action: 'send-broadcast', title: 'Judul', message: 'Isi', tone: 'info', durationMinutes: 0 },
      { action: 'send-broadcast', title: 'Judul', message: 'Isi', tone: 'info', durationMinutes: 2000 },
      { action: 'send-broadcast', title: 'Judul', message: 'Isi', senderName: 'Spoof' },
      { action: 'cancel-broadcast', id: 0 },
      { action: 'list-broadcasts', extra: true },
    ]) {
      expect((await handleAdminRequest(request(bad), { actor: ACTOR, sessionId: SESSION, service })).status).toBe(400);
    }
    expect(mock.sendBroadcast).not.toHaveBeenCalled();

    const sent = await handleAdminRequest(
      request({ action: 'send-broadcast', title: '  Pengumuman  ', message: '  Isi pesan  ', tone: 'highlight', durationMinutes: 30 }),
      { actor: ACTOR, sessionId: SESSION, service },
    );
    expect(sent.status).toBe(200);
    expect(mock.sendBroadcast).toHaveBeenCalledWith(ACTOR, SESSION, 'Pengumuman', 'Isi pesan', 'highlight', 30);

    const listed = await handleAdminRequest(request({ action: 'list-broadcasts' }), { actor: ACTOR, sessionId: SESSION, service });
    expect(listed.status).toBe(200);
    expect(mock.listBroadcasts).toHaveBeenCalledWith(ACTOR, SESSION);

    const cancelled = await handleAdminRequest(request({ action: 'cancel-broadcast', id: 1 }), { actor: ACTOR, sessionId: SESSION, service });
    expect(cancelled.status).toBe(200);
    expect(mock.cancelBroadcast).toHaveBeenCalledWith(ACTOR, SESSION, 1);
  });
});
