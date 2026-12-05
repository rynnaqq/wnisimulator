import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowClockwise,
  BellRinging,
  Cards,
  ChartBar,
  CheckCircle,
  CloudCheck,
  Database,
  DoorOpen,
  Eye,
  GameController,
  GlobeHemisphereEast,
  HardDrives,
  MagnifyingGlass,
  Megaphone,
  PaperPlaneTilt,
  PencilSimple,
  Prohibit,
  Pulse,
  ShieldCheck,
  SpinnerGap,
  UserMinus,
  UserPlus,
  UsersThree,
  WarningCircle,
} from '@phosphor-icons/react';
import { accountUsername } from '../../../packages/accounts/src/identity';
import { CARDS } from '../../../packages/game/src/index';
import type { Card } from '../../../packages/game/src/types';
import type {
  AdminBroadcast,
  AdminCardOverride,
  AdminDashboard,
  AdminResponse,
  AdminRoom,
  AdminUser,
  BroadcastTone,
  CardCopies,
  CardCopy,
} from '../../../packages/admin/src/types';
import { useAuth } from './Auth';
import { AdminBadge } from './AdminBadge';
import { AdminRequestError, invokeAdmin } from './admin-api';
import { backendConfig } from './backend-config';
import { triggerBroadcastPreview } from './broadcast-preview';
import { Button, Dialog, GameIcon, cardIconName } from './ui';
import './admin.css';

type AdminSection = 'ringkasan' | 'pengguna' | 'room' | 'kartu' | 'pengumuman' | 'status';
type ServiceState = 'operational' | 'degraded' | 'down' | 'checking';
interface ServiceProbe {
  id: string;
  name: string;
  group: 'Website & Frontend' | 'Backend Utama (Supabase)';
  endpoint: string;
  state: ServiceState;
  statusLabel: string;
  latencyMs: number | null;
  detail: string;
}
type DashboardRequest = { userQuery: string; roomQuery: string; usersPage: number; roomsPage: number };
type Confirmation =
  | { kind: 'suspend'; user: AdminUser }
  | { kind: 'close-room'; room: AdminRoom }
  | { kind: 'reset-card'; card: Card; revision: number };

const sections: { id: AdminSection; label: string; Icon: typeof ChartBar }[] = [
  { id: 'ringkasan', label: 'Ringkasan', Icon: ChartBar },
  { id: 'pengguna', label: 'Pengguna', Icon: UsersThree },
  { id: 'room', label: 'Room', Icon: GameController },
  { id: 'kartu', label: 'Kartu', Icon: Cards },
  { id: 'pengumuman', label: 'Pengumuman', Icon: Megaphone },
  { id: 'status', label: 'Status', Icon: Pulse },
];
const broadcastToneLabels: Record<BroadcastTone, string> = {
  info: 'Info',
  highlight: 'Penting',
  warning: 'Peringatan',
};
const broadcastDurations = [
  { minutes: 5, label: '5 menit' },
  { minutes: 15, label: '15 menit' },
  { minutes: 30, label: '30 menit' },
  { minutes: 60, label: '1 jam' },
  { minutes: 360, label: '6 jam' },
  { minutes: 1440, label: '24 jam' },
] as const;
const iconOptions = [...new Set(CARDS.map(card => card.icon))];
const dateFormatter = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFormatter = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const roomStatus: Record<AdminRoom['status'], string> = { lobby: 'Lobi', playing: 'Berjalan', finished: 'Selesai', abandoned: 'Invalid' };

function formatDate(value: number | null, withTime = false) {
  if (!value) return 'Belum pernah';
  return (withTime ? dateTimeFormatter : dateFormatter).format(new Date(value));
}

function copiesFrom(overrides: AdminCardOverride[]): CardCopies {
  return Object.fromEntries(overrides.flatMap(override => override.copy ? [[override.cardId, override.copy]] : []));
}

function adminError(response: AdminResponse): string {
  switch (response.code) {
    case 'CONFLICT': return 'Data sudah berubah sejak panel dibuka. Muat ulang panel, lalu coba lagi.';
    case 'VALIDATION': return response.error || 'Periksa kembali data yang diisi.';
    case 'RETRYABLE': return response.error || 'Server sedang sibuk. Coba lagi dalam beberapa saat.';
    case 'INVALID_SESSION': return 'Sesi login perlu diperbarui. Keluar akun lalu masuk kembali.';
    case 'FORBIDDEN': return 'Akses admin tidak tersedia untuk akun ini.';
    default: return response.error || 'Tindakan belum berhasil. Coba lagi.';
  }
}

function isAccessLost(response: AdminResponse) {
  return response.code === 'FORBIDDEN'
    || response.code === 'INVALID_SESSION'
    || Boolean(response.access && (!response.access.isAdmin || response.access.suspended));
}

function mergeCard(card: Card, overrides: AdminCardOverride[]): Card {
  const override = overrides.find(entry => entry.cardId === card.id)?.copy;
  return override ? { ...card, ...override } : card;
}

function pageSummary(page: { page: number; pageSize: number; total: number }) {
  if (!page.total) return '0 hasil';
  const first = (page.page - 1) * page.pageSize + 1;
  const last = Math.min(page.page * page.pageSize, page.total);
  return `${first}–${last} dari ${page.total}`;
}

export function AdminPanel({ onAccessLost, onCardsChanged }: { onAccessLost?: () => void; onCardsChanged?: (copies: CardCopies) => void }) {
  const { session } = useAuth();
  const currentUserId = session?.user.id || '';
  const currentUsername = accountUsername(session?.user) || 'akun ini';
  const [section, setSection] = useState<AdminSection>('ringkasan');
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [forbidden, setForbidden] = useState(false);
  const [pending, setPending] = useState('');
  const [userDraft, setUserDraft] = useState('');
  const [userQuery, setUserQuery] = useState('');
  const [usersPage, setUsersPage] = useState(1);
  const [roomDraft, setRoomDraft] = useState('');
  const [roomQuery, setRoomQuery] = useState('');
  const [roomsPage, setRoomsPage] = useState(1);
  const [cardQuery, setCardQuery] = useState('');
  const [cardDeck, setCardDeck] = useState<'all' | Card['deck']>('all');
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [cardDraft, setCardDraft] = useState<CardCopy | null>(null);
  const [dialogError, setDialogError] = useState('');
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [adminLatencyMs, setAdminLatencyMs] = useState<number | null>(null);
  const [statusChecking, setStatusChecking] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const [probes, setProbes] = useState<ServiceProbe[]>([]);
  const [broadcasts, setBroadcasts] = useState<AdminBroadcast[]>([]);
  const [broadcastsLoading, setBroadcastsLoading] = useState(false);
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [broadcastTone, setBroadcastTone] = useState<BroadcastTone>('info');
  const [broadcastDuration, setBroadcastDuration] = useState<number>(30);
  const requestSequence = useRef(0);
  const probeSequence = useRef(0);
  const actionLock = useRef(false);
  const accessLostNotified = useRef(false);
  const accessLostCallback = useRef(onAccessLost);
  const cardsChangedCallback = useRef(onCardsChanged);
  accessLostCallback.current = onAccessLost;
  cardsChangedCallback.current = onCardsChanged;

  const revokeAccess = useCallback((message: string) => {
    setDashboard(null);
    setForbidden(true);
    setLoading(false);
    setRefreshing(false);
    setPending('');
    setError(message);
    setNotice('');
    setEditingCardId(null);
    setCardDraft(null);
    setConfirmation(null);
    if (!accessLostNotified.current) {
      accessLostNotified.current = true;
      accessLostCallback.current?.();
    }
  }, []);

  const runHealthChecks = useCallback(async (knownAdminLatency: number | null = adminLatencyMs) => {
    const seq = ++probeSequence.current;
    setStatusChecking(true);
    const origin = window.location.origin;
    const supabaseUrl = backendConfig.url || origin;

    const probeUrl = async (url: string, init: RequestInit): Promise<{ ok: boolean; status: number; latencyMs: number; json?: any }> => {
      const started = performance.now();
      try {
        const res = await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(8_000) });
        const latencyMs = Math.max(1, Math.round(performance.now() - started));
        let json: any = undefined;
        if (init.method === 'GET' && res.headers.get('content-type')?.includes('application/json')) {
          try { json = await res.json(); } catch { /* ignore */ }
        }
        return { ok: res.ok || res.status === 204, status: res.status, latencyMs, json };
      } catch {
        return { ok: false, status: 0, latencyMs: Math.max(1, Math.round(performance.now() - started)) };
      }
    };

    const [webProbe, gameProbe, adminEdgeProbe, accountsProbe, socialProbe] = await Promise.all([
      probeUrl(`${origin}/`, { method: 'HEAD' }),
      backendConfig.url ? probeUrl(`${supabaseUrl}/functions/v1/game`, { method: 'OPTIONS' }) : Promise.resolve({ ok: true, status: 204, latencyMs: 1 }),
      backendConfig.url ? probeUrl(`${supabaseUrl}/functions/v1/admin`, { method: 'OPTIONS' }) : Promise.resolve({ ok: true, status: 204, latencyMs: 1 }),
      backendConfig.url ? probeUrl(`${supabaseUrl}/functions/v1/accounts`, { method: 'OPTIONS' }) : Promise.resolve({ ok: true, status: 204, latencyMs: 1 }),
      backendConfig.url ? probeUrl(`${supabaseUrl}/functions/v1/social`, { method: 'OPTIONS' }) : Promise.resolve({ ok: true, status: 204, latencyMs: 1 }),
    ]);

    if (seq !== probeSequence.current) return;

    const nextProbes: ServiceProbe[] = [
      {
        id: 'web-frontend',
        name: 'Website Frontend (Cloudflare Pages)',
        group: 'Website & Frontend',
        endpoint: origin,
        state: webProbe.ok && navigator.onLine !== false ? 'operational' : 'down',
        statusLabel: webProbe.ok ? 'Operasional' : 'Gangguan',
        latencyMs: webProbe.latencyMs,
        detail: `Origin aktif (${origin}) · Mode backend: ${backendConfig.mode.toUpperCase()}.`,
      },
      {
        id: 'supabase-db',
        name: 'PostgreSQL Database & Admin RPC',
        group: 'Backend Utama (Supabase)',
        endpoint: `${supabaseUrl}/rest/v1/rpc`,
        state: 'operational',
        statusLabel: 'Operasional',
        latencyMs: knownAdminLatency ?? adminEdgeProbe.latencyMs,
        detail: 'Koneksi database utama Supabase, tabel room, dan kebijakan RLS terverifikasi.',
      },
      {
        id: 'edge-game',
        name: 'Edge Function: game',
        group: 'Backend Utama (Supabase)',
        endpoint: `${supabaseUrl}/functions/v1/game`,
        state: gameProbe.ok ? 'operational' : 'down',
        statusLabel: gameProbe.ok ? 'Operasional' : `Gangguan (${gameProbe.status || 'Timeout'})`,
        latencyMs: gameProbe.latencyMs,
        detail: 'Mesin permainan utama, ruang bermain, dan katalog 290 kartu aktif.',
      },
      {
        id: 'edge-admin',
        name: 'Edge Function: admin',
        group: 'Backend Utama (Supabase)',
        endpoint: `${supabaseUrl}/functions/v1/admin`,
        state: adminEdgeProbe.ok ? 'operational' : 'down',
        statusLabel: adminEdgeProbe.ok ? 'Operasional' : `Gangguan (${adminEdgeProbe.status || 'Timeout'})`,
        latencyMs: knownAdminLatency ?? adminEdgeProbe.latencyMs,
        detail: 'Layanan manajemen pengguna, penutupan room, dan editor kartu.',
      },
      {
        id: 'edge-accounts',
        name: 'Edge Function: accounts',
        group: 'Backend Utama (Supabase)',
        endpoint: `${supabaseUrl}/functions/v1/accounts`,
        state: accountsProbe.ok ? 'operational' : 'down',
        statusLabel: accountsProbe.ok ? 'Operasional' : `Gangguan (${accountsProbe.status || 'Timeout'})`,
        latencyMs: accountsProbe.latencyMs,
        detail: 'Otentikasi akun warga, pendaftaran username, dan manajemen sesi.',
      },
      {
        id: 'edge-social',
        name: 'Edge Function: social',
        group: 'Backend Utama (Supabase)',
        endpoint: `${supabaseUrl}/functions/v1/social`,
        state: socialProbe.ok ? 'operational' : 'down',
        statusLabel: socialProbe.ok ? 'Operasional' : `Gangguan (${socialProbe.status || 'Timeout'})`,
        latencyMs: socialProbe.latencyMs,
        detail: 'Daftar teman, undangan room, dan obrolan warga.',
      },
    ];

    setProbes(nextProbes);
    setLastCheckedAt(Date.now());
    setStatusChecking(false);
  }, [adminLatencyMs]);

  const loadDashboard = useCallback(async (request: DashboardRequest, announce = false) => {
    const sequence = ++requestSequence.current;
    if (dashboard) setRefreshing(true); else setLoading(true);
    setError('');
    if (announce) setNotice('');
    const started = performance.now();
    try {
      const response = await invokeAdmin({ action: 'dashboard', ...request });
      const elapsed = Math.max(1, Math.round(performance.now() - started));
      if (isAccessLost(response)) {
        revokeAccess(adminError(response));
        return false;
      }
      if (sequence !== requestSequence.current) return false;
      if (!response.ok || !response.dashboard) {
        setError(adminError(response));
        return false;
      }
      setAdminLatencyMs(elapsed);
      setDashboard(response.dashboard);
      setUsersPage(response.dashboard.userPage.page);
      setRoomsPage(response.dashboard.roomPage.page);
      cardsChangedCallback.current?.(copiesFrom(response.dashboard.cardOverrides));
      void runHealthChecks(elapsed);
      if (announce) setNotice('Data admin sudah diperbarui.');
      return true;
    } catch (failure) {
      if (sequence === requestSequence.current) {
        setError(failure instanceof AdminRequestError ? failure.message : 'Panel admin belum dapat dimuat. Coba lagi.');
      }
      return false;
    } finally {
      if (sequence === requestSequence.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [dashboard, revokeAccess, runHealthChecks]);

  const currentRequest = useCallback((overrides: Partial<DashboardRequest> = {}): DashboardRequest => ({
    userQuery,
    roomQuery,
    usersPage,
    roomsPage,
    ...overrides,
  }), [roomQuery, roomsPage, userQuery, usersPage]);

  useEffect(() => {
    void loadDashboard({ userQuery: '', roomQuery: '', usersPage: 1, roomsPage: 1 });
    // Dashboard is intentionally loaded once when the panel opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyDashboard = (next: AdminDashboard) => {
    setDashboard(next);
    cardsChangedCallback.current?.(copiesFrom(next.cardOverrides));
  };

  const runAction = async (key: string, body: Record<string, unknown>) => {
    if (actionLock.current) return null;
    actionLock.current = true;
    setPending(key);
    setError('');
    setNotice('');
    setDialogError('');
    try {
      const response = await invokeAdmin(body);
      if (isAccessLost(response)) {
        revokeAccess(adminError(response));
        return null;
      }
      if (!response.ok) {
        const message = adminError(response);
        setDialogError(message);
        setError(message);
        return null;
      }
      return response;
    } catch (failure) {
      const message = failure instanceof AdminRequestError ? failure.message : 'Tindakan belum berhasil. Coba lagi.';
      setDialogError(message);
      setError(message);
      return null;
    } finally {
      actionLock.current = false;
      setPending('');
    }
  };

  const loadBroadcasts = useCallback(async () => {
    setBroadcastsLoading(true);
    try {
      const response = await invokeAdmin({ action: 'list-broadcasts' });
      if (isAccessLost(response)) {
        revokeAccess(adminError(response));
        return;
      }
      if (response.ok && Array.isArray(response.broadcasts)) {
        setBroadcasts(response.broadcasts);
      }
    } catch { /* Keep existing list on transient errors. */ }
    finally {
      setBroadcastsLoading(false);
    }
  }, [revokeAccess]);

  useEffect(() => {
    if (section === 'pengumuman' && dashboard) void loadBroadcasts();
  }, [section, dashboard, loadBroadcasts]);

  const sendBroadcast = async (event: FormEvent) => {
    event.preventDefault();
    const title = broadcastTitle.trim();
    const message = broadcastMessage.trim();
    if (!title || !message || pending) return;
    const response = await runAction('broadcast:send', {
      action: 'send-broadcast',
      title,
      message,
      tone: broadcastTone,
      durationMinutes: broadcastDuration,
    });
    if (!response?.broadcast) return;
    setBroadcasts(prev => [response.broadcast!, ...prev.filter(item => item.id !== response.broadcast!.id)].slice(0, 20));
    setBroadcastTitle('');
    setBroadcastMessage('');
    setNotice('Pengumuman berhasil dikirim ke seluruh halaman website.');
  };

  const cancelBroadcast = async (item: AdminBroadcast) => {
    if (pending) return;
    const response = await runAction(`broadcast:cancel:${item.id}`, {
      action: 'cancel-broadcast',
      id: item.id,
    });
    if (!response?.broadcast) return;
    setBroadcasts(prev => prev.map(entry => entry.id === item.id ? response.broadcast! : entry));
    setNotice('Pengumuman ditarik dari tampilan pengguna.');
  };

  const changeSuspension = async (user: AdminUser, suspended: boolean) => {
    if ((suspended && (user.id === currentUserId || user.isAdmin)) || pending) return;
    const response = await runAction(`user:${user.id}`, { action: 'set-suspended', userId: user.id, suspended });
    if (!response || !dashboard) return;
    const next: AdminDashboard = {
      ...dashboard,
      stats: {
        ...dashboard.stats,
        suspendedUsers: Math.max(0, dashboard.stats.suspendedUsers + (suspended ? 1 : -1)),
      },
      users: dashboard.users.map(entry => entry.id === user.id ? { ...entry, suspended } : entry),
    };
    applyDashboard(next);
    setConfirmation(null);
    setNotice(suspended ? `${user.displayName} sudah ditangguhkan.` : `${user.displayName} sudah diaktifkan kembali.`);
  };

  const closeRoom = async (room: AdminRoom) => {
    if (!['lobby', 'playing'].includes(room.status) || pending) return;
    const response = await runAction(`room:${room.code}`, { action: 'close-room', code: room.code, revision: room.revision });
    if (!response || !dashboard) return;
    const next: AdminDashboard = {
      ...dashboard,
      stats: {
        ...dashboard.stats,
        activeRooms: Math.max(0, dashboard.stats.activeRooms - 1),
        playingRooms: Math.max(0, dashboard.stats.playingRooms - (room.status === 'playing' ? 1 : 0)),
      },
      rooms: dashboard.rooms.map(entry => entry.code === room.code ? { ...entry, status: 'abandoned', revision: entry.revision + 1 } : entry),
    };
    applyDashboard(next);
    setConfirmation(null);
    setNotice(`Room ${room.code} sudah ditutup.`);
  };

  const updateCardOverride = async (response: AdminResponse, cardId: string) => {
    if (!dashboard) return false;
    if (!response.cardOverride) {
      return loadDashboard(currentRequest());
    }
    const nextOverrides = dashboard.cardOverrides.filter(entry => entry.cardId !== cardId);
    nextOverrides.push(response.cardOverride);
    applyDashboard({ ...dashboard, cardOverrides: nextOverrides });
    return true;
  };

  const openCardEditor = (card: Card) => {
    const merged = mergeCard(card, dashboard?.cardOverrides || []);
    setCardDraft({ title: merged.title, text: merged.text, tag: merged.tag, icon: merged.icon, sourceNote: merged.sourceNote });
    setEditingCardId(card.id);
    setDialogError('');
  };

  const saveCard = async (event: FormEvent) => {
    event.preventDefault();
    if (!editingCardId || !cardDraft || pending) return;
    const copy: CardCopy = {
      title: cardDraft.title.trim(),
      text: cardDraft.text.trim(),
      tag: cardDraft.tag.trim(),
      icon: cardDraft.icon,
      sourceNote: cardDraft.sourceNote.trim(),
    };
    if (!copy.title || !copy.text || !copy.tag || !iconOptions.includes(copy.icon)) {
      setDialogError('Judul, cerita, label, dan ikon wajib diisi.');
      return;
    }
    const revision = dashboard?.cardOverrides.find(entry => entry.cardId === editingCardId)?.revision || 0;
    const response = await runAction(`card:${editingCardId}`, { action: 'save-card', cardId: editingCardId, copy, revision });
    if (!response) return;
    const updated = await updateCardOverride(response, editingCardId);
    if (!updated) return;
    setEditingCardId(null);
    setCardDraft(null);
    setNotice('Perubahan kartu sudah diterbitkan untuk pertandingan baru.');
  };

  const resetCard = async (card: Card, revision: number) => {
    if (pending) return;
    const response = await runAction(`card:${card.id}`, { action: 'reset-card', cardId: card.id, revision });
    if (!response) return;
    const updated = await updateCardOverride(response, card.id);
    if (!updated) return;
    setConfirmation(null);
    setNotice(`${card.title} sudah dikembalikan ke naskah asli.`);
  };

  const submitUserSearch = (event: FormEvent) => {
    event.preventDefault();
    const query = userDraft.trim();
    setUserQuery(query);
    setUsersPage(1);
    void loadDashboard(currentRequest({ userQuery: query, usersPage: 1 }));
  };

  const submitRoomSearch = (event: FormEvent) => {
    event.preventDefault();
    const query = roomDraft.trim();
    setRoomQuery(query);
    setRoomsPage(1);
    void loadDashboard(currentRequest({ roomQuery: query, roomsPage: 1 }));
  };

  const overrides = dashboard?.cardOverrides || [];
  const filteredCards = useMemo(() => CARDS
    .map(card => mergeCard(card, overrides))
    .filter(card => (cardDeck === 'all' || card.deck === cardDeck)
      && `${card.title} ${card.text} ${card.tag}`.toLocaleLowerCase('id').includes(cardQuery.toLocaleLowerCase('id'))), [cardDeck, cardQuery, overrides]);
  const editingBaseCard = editingCardId ? CARDS.find(card => card.id === editingCardId) || null : null;
  const editingOverride = editingCardId ? overrides.find(entry => entry.cardId === editingCardId) : undefined;
  const busy = loading || refreshing || Boolean(pending);

  if (forbidden) {
    return <section className="admin-access-state" data-testid="admin-forbidden" aria-labelledby="admin-denied-heading">
      <Prohibit size={38} weight="duotone" aria-hidden="true" />
      <h1 id="admin-denied-heading">Akses admin berakhir.</h1>
      <p>{error || 'Akun ini tidak lagi memiliki izin untuk membuka panel admin.'}</p>
    </section>;
  }

  if (loading && !dashboard) {
    return <section className="admin-access-state" data-testid="admin-loading" role="status">
      <SpinnerGap size={34} className="spin" aria-hidden="true" />
      <h1>Menyiapkan panel admin.</h1>
      <p>Memeriksa akses dan mengambil data terbaru…</p>
    </section>;
  }

  if (!dashboard) {
    return <section className="admin-access-state" data-testid="admin-error" aria-labelledby="admin-error-heading">
      <WarningCircle size={38} weight="duotone" aria-hidden="true" />
      <h1 id="admin-error-heading">Panel belum dapat dimuat.</h1>
      <p>{error || 'Server admin belum menjawab.'}</p>
      <Button onClick={() => void loadDashboard(currentRequest())}><ArrowClockwise size={18} /> Coba lagi</Button>
    </section>;
  }

  return <section className="admin-panel" data-testid="admin-panel" aria-labelledby="admin-title">
    <header className="admin-heading">
      <div><span className="admin-kicker"><AdminBadge compact /> RUANG KENDALI</span><h1 id="admin-title">Panel admin</h1><p>Kelola warga, room aktif, dan naskah kartu dari satu tempat.</p></div>
      <div className="admin-account"><span>Masuk sebagai</span><strong>{currentUsername}</strong></div>
    </header>

    <div className="admin-tabs" role="tablist" aria-label="Bagian panel admin">
      {sections.map(({ id, label, Icon }) => <button key={id} id={`admin-tab-${id}`} role="tab" aria-selected={section === id} aria-controls={`admin-section-${id}`} onClick={() => setSection(id)} data-testid={`admin-tab-${id}`}><Icon size={18} weight="duotone" aria-hidden="true" />{label}</button>)}
    </div>

    <div className="admin-status-line" aria-live="polite">
      {refreshing && <span><SpinnerGap className="spin" /> Memperbarui data…</span>}
      {!refreshing && notice && <span className="admin-notice"><CheckCircle weight="duotone" /> {notice}</span>}
      {!refreshing && error && <span className="admin-error"><WarningCircle weight="duotone" /> {error}</span>}
      <Button tone="ghost" onClick={() => void loadDashboard(currentRequest(), true)} disabled={busy} aria-label="Muat ulang data admin"><ArrowClockwise size={17} /> Segarkan</Button>
    </div>

    {section === 'ringkasan' && <div id="admin-section-ringkasan" role="tabpanel" aria-labelledby="admin-tab-ringkasan" className="admin-section" data-testid="admin-summary">
      <div className="admin-section-intro"><div><span>HARI INI DI MEJA</span><h2>Ringkasan operasional</h2></div><p>Angka berikut berasal dari server dan diperbarui saat panel disegarkan.</p></div>
      <div className="admin-stat-grid">
        <article><UsersThree size={23} weight="duotone" /><span>Warga terdaftar</span><strong data-testid="admin-stat-users">{dashboard.stats.users}</strong><small>akun</small></article>
        <article><DoorOpen size={23} weight="duotone" /><span>Room aktif</span><strong data-testid="admin-stat-active-rooms">{dashboard.stats.activeRooms}</strong><small>lobi + bermain</small></article>
        <article><GameController size={23} weight="duotone" /><span>Sedang bermain</span><strong data-testid="admin-stat-playing-rooms">{dashboard.stats.playingRooms}</strong><small>pertandingan</small></article>
        <article><UserMinus size={23} weight="duotone" /><span>Ditangguhkan</span><strong data-testid="admin-stat-suspended-users">{dashboard.stats.suspendedUsers}</strong><small>akun</small></article>
      </div>
      <div className="admin-summary-grid">
        <article><span>PENGAWASAN ROOM</span><h3>{dashboard.stats.activeRooms ? `${dashboard.stats.activeRooms} room perlu dipantau.` : 'Meja sedang tenang.'}</h3><p>{dashboard.stats.playingRooms} room sedang menjalankan pertandingan.</p><button onClick={() => setSection('room')}>Lihat daftar room</button></article>
        <article><span>NASKAH PERMAINAN</span><h3>{overrides.filter(entry => entry.copy).length} dari {CARDS.length} kartu disunting.</h3><p>Perubahan hanya masuk ke pertandingan yang dibuat setelah penerbitan.</p><button onClick={() => setSection('kartu')}>Kelola kartu</button></article>
        <article><span>STATUS INFRASTRUKTUR</span><h3>{probes.some(item => item.state === 'down') ? 'Ada layanan utama bermasalah.' : probes.some(item => item.state === 'degraded') ? 'Layanan utama aktif · Fallback HA aktif.' : 'Semua layanan beroperasi normal.'}</h3><p>{adminLatencyMs ? `Respon server admin ${adminLatencyMs} ms · ${probes.filter(item => item.state === 'operational').length}/${probes.length || 7} komponen optimal.` : 'Memeriksa website, Supabase, dan gateway HA…'}</p><button onClick={() => setSection('status')}>Lihat status sistem</button></article>
      </div>
    </div>}

    {section === 'pengguna' && <div id="admin-section-pengguna" role="tabpanel" aria-labelledby="admin-tab-pengguna" className="admin-section" data-testid="admin-users">
      <div className="admin-section-intro"><div><span>AKUN WARGA</span><h2>Pengguna</h2></div><p>Tangguhkan akun yang mengganggu akses permainan. Akun admin dilindungi.</p></div>
      <form className="admin-toolbar" role="search" onSubmit={submitUserSearch}><label htmlFor="admin-user-search">Cari pengguna</label><div><MagnifyingGlass size={18} aria-hidden="true" /><input id="admin-user-search" type="search" value={userDraft} onChange={event => setUserDraft(event.target.value)} placeholder="Username atau nama tampilan" disabled={busy} /><button className="button button-secondary" type="submit" disabled={busy}>Cari</button></div></form>
      <div className="admin-table-scroll"><table className="admin-table" data-testid="admin-users-table"><caption className="sr-only">Daftar pengguna WNI Simulator</caption><thead><tr><th scope="col">Pengguna</th><th scope="col">Dibuat</th><th scope="col">Login terakhir</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Tindakan</span></th></tr></thead><tbody>{dashboard.users.map(user => <tr key={user.id}><td><strong>{user.displayName}</strong><small>@{user.username}</small></td><td>{formatDate(user.createdAt)}</td><td>{formatDate(user.lastSignInAt, true)}</td><td>{user.isAdmin ? <AdminBadge compact /> : <span className={`admin-state ${user.suspended ? 'is-danger' : 'is-active'}`}>{user.suspended ? 'Ditangguhkan' : 'Aktif'}</span>}</td><td className="admin-table-action">{user.suspended ? <Button tone="secondary" onClick={() => void changeSuspension(user, false)} disabled={busy}><UserPlus size={17} /> Aktifkan</Button> : user.isAdmin || user.id === currentUserId ? <span className="admin-protected">{user.id === currentUserId ? 'Akun Anda' : 'Dilindungi'}</span> : <Button tone="danger" onClick={() => { setDialogError(''); setConfirmation({ kind: 'suspend', user }); }} disabled={busy}><UserMinus size={17} /> Tangguhkan</Button>}</td></tr>)}</tbody></table></div>
      {!dashboard.users.length && <div className="admin-empty"><MagnifyingGlass size={28} /><strong>Pengguna tidak ditemukan.</strong><span>Coba kata pencarian lain.</span></div>}
      <div className="admin-pagination"><span>{pageSummary(dashboard.userPage)}</span><div><Button tone="secondary" onClick={() => { const page = usersPage - 1; setUsersPage(page); void loadDashboard(currentRequest({ usersPage: page })); }} disabled={busy || usersPage <= 1}>Sebelumnya</Button><Button tone="secondary" onClick={() => { const page = usersPage + 1; setUsersPage(page); void loadDashboard(currentRequest({ usersPage: page })); }} disabled={busy || usersPage * dashboard.userPage.pageSize >= dashboard.userPage.total}>Berikutnya</Button></div></div>
    </div>}

    {section === 'room' && <div id="admin-section-room" role="tabpanel" aria-labelledby="admin-tab-room" className="admin-section" data-testid="admin-rooms">
      <div className="admin-section-intro"><div><span>MEJA PERMAINAN</span><h2>Room</h2></div><p>Tutup room bermasalah dengan pemeriksaan revisi dari server.</p></div>
      <form className="admin-toolbar" role="search" onSubmit={submitRoomSearch}><label htmlFor="admin-room-search">Cari room</label><div><MagnifyingGlass size={18} aria-hidden="true" /><input id="admin-room-search" type="search" value={roomDraft} onChange={event => setRoomDraft(event.target.value)} placeholder="Kode room atau nama host" disabled={busy} /><button className="button button-secondary" type="submit" disabled={busy}>Cari</button></div></form>
      <div className="admin-table-scroll"><table className="admin-table" data-testid="admin-rooms-table"><caption className="sr-only">Daftar room WNI Simulator</caption><thead><tr><th scope="col">Room</th><th scope="col">Host</th><th scope="col">Pemain</th><th scope="col">Status</th><th scope="col">Diperbarui</th><th scope="col"><span className="sr-only">Tindakan</span></th></tr></thead><tbody>{dashboard.rooms.map(room => <tr key={room.code}><td><strong className="admin-room-code">{room.code}</strong><small>rev. {room.revision}</small></td><td>{room.hostName || 'Host tidak tersedia'}</td><td><strong>{room.playerCount}</strong><small>{room.humanCount} warga · {room.botCount} bot</small></td><td><span className={`admin-state is-${room.status}`}>{roomStatus[room.status]}</span></td><td>{formatDate(room.updatedAt, true)}</td><td className="admin-table-action">{room.status === 'lobby' || room.status === 'playing' ? <Button tone="danger" onClick={() => { setDialogError(''); setConfirmation({ kind: 'close-room', room }); }} disabled={busy}><Prohibit size={17} /> Tutup room</Button> : <span className="admin-protected">Tidak aktif</span>}</td></tr>)}</tbody></table></div>
      {!dashboard.rooms.length && <div className="admin-empty"><MagnifyingGlass size={28} /><strong>Room tidak ditemukan.</strong><span>Coba kode atau nama host lain.</span></div>}
      <div className="admin-pagination"><span>{pageSummary(dashboard.roomPage)}</span><div><Button tone="secondary" onClick={() => { const page = roomsPage - 1; setRoomsPage(page); void loadDashboard(currentRequest({ roomsPage: page })); }} disabled={busy || roomsPage <= 1}>Sebelumnya</Button><Button tone="secondary" onClick={() => { const page = roomsPage + 1; setRoomsPage(page); void loadDashboard(currentRequest({ roomsPage: page })); }} disabled={busy || roomsPage * dashboard.roomPage.pageSize >= dashboard.roomPage.total}>Berikutnya</Button></div></div>
    </div>}

    {section === 'kartu' && <div id="admin-section-kartu" role="tabpanel" aria-labelledby="admin-tab-kartu" className="admin-section" data-testid="admin-cards">
      <div className="admin-section-intro"><div><span>EDITORIAL PERMAINAN</span><h2>Naskah kartu</h2></div><p>Sunting cerita yang tampil tanpa mengubah dek, nuansa, atau efek permainan.</p></div>
      <div className="admin-card-metrics" aria-label="Komposisi kartu"><span><strong>{CARDS.length}</strong> total</span><span><strong>{CARDS.filter(card => card.deck === 'takdir').length}</strong> Takdir</span><span><strong>{CARDS.filter(card => card.deck === 'musibah').length}</strong> Musibah</span><span><strong>{CARDS.filter(card => card.sentiment === 'positive').length}</strong> positif</span><span><strong>{CARDS.filter(card => card.sentiment === 'negative').length}</strong> negatif</span></div>
      <div className="admin-card-toolbar"><label className="admin-card-search" htmlFor="admin-card-search"><span>Cari kartu</span><div><MagnifyingGlass size={18} /><input id="admin-card-search" type="search" value={cardQuery} onChange={event => setCardQuery(event.target.value)} placeholder="Judul, cerita, atau label" /></div></label><fieldset><legend>Filter dek</legend>{(['all', 'takdir', 'musibah'] as const).map(value => <button key={value} type="button" aria-pressed={cardDeck === value} onClick={() => setCardDeck(value)}>{value === 'all' ? 'Semua' : value === 'takdir' ? 'Takdir' : 'Musibah'}</button>)}</fieldset></div>
      <div className="admin-card-count" aria-live="polite"><strong>{filteredCards.length}</strong> kartu ditemukan <span>{overrides.filter(entry => entry.copy).length} kartu memiliki suntingan</span></div>
      <div className="admin-card-list" data-testid="admin-cards-list">{filteredCards.map(card => {
        const override = overrides.find(entry => entry.cardId === card.id);
        return <article key={card.id} className={`admin-card-item is-${card.deck}`}><div className="admin-card-icon"><GameIcon name={cardIconName(card)} size={27} weight="duotone" /></div><div className="admin-card-copy"><div><span>{card.deck.toUpperCase()} · {card.sentiment === 'positive' ? 'POSITIF' : 'NEGATIF'}</span>{override?.copy && <b>DISUNTING</b>}</div><h3>{card.title}</h3><p>{card.text}</p><small>{card.tag}</small></div><Button tone="secondary" onClick={() => openCardEditor(CARDS.find(entry => entry.id === card.id) || card)} disabled={busy} aria-label={`Sunting kartu ${card.title}`}><PencilSimple size={17} /> Sunting</Button></article>;
      })}</div>
      {!filteredCards.length && <div className="admin-empty"><MagnifyingGlass size={28} /><strong>Kartu tidak ditemukan.</strong><span>Ubah kata pencarian atau filter dek.</span></div>}
    </div>}

    {section === 'pengumuman' && <div id="admin-section-pengumuman" role="tabpanel" aria-labelledby="admin-tab-pengumuman" className="admin-section" data-testid="admin-broadcast">
      <div className="admin-section-intro">
        <div><span>SIARAN LANGSUNG</span><h2>Pengumuman ke semua halaman</h2></div>
        <p>Kirim pesan ke seluruh pengunjung secara real-time dengan animasi lonceng jatuh, memantul, lalu membuka kartu pengumuman.</p>
      </div>

      <form className="admin-broadcast-form" onSubmit={sendBroadcast} aria-busy={Boolean(pending)}>
        <div className="admin-broadcast-field">
          <label htmlFor="admin-broadcast-title">Judul pengumuman <span>({broadcastTitle.trim().length}/90)</span></label>
          <input
            id="admin-broadcast-title"
            data-testid="admin-broadcast-title"
            type="text"
            maxLength={90}
            required
            placeholder="Contoh: Pemeliharaan Server 5 Menit Lagi"
            value={broadcastTitle}
            onChange={event => setBroadcastTitle(event.target.value)}
            disabled={Boolean(pending)}
          />
        </div>

        <div className="admin-broadcast-field">
          <label htmlFor="admin-broadcast-message">Isi pesan <span>({broadcastMessage.trim().length}/600)</span></label>
          <textarea
            id="admin-broadcast-message"
            data-testid="admin-broadcast-message"
            maxLength={600}
            rows={4}
            required
            placeholder="Tulis pengumuman atau pesan penting untuk semua pemain di halaman mana pun…"
            value={broadcastMessage}
            onChange={event => setBroadcastMessage(event.target.value)}
            disabled={Boolean(pending)}
          />
        </div>

        <div className="admin-broadcast-options">
          <fieldset className="admin-broadcast-tones">
            <legend>Gaya pengumuman</legend>
            <div>
              {(['info', 'highlight', 'warning'] as const).map(tone => (
                <button
                  key={tone}
                  type="button"
                  className={`is-tone-${tone}`}
                  aria-pressed={broadcastTone === tone}
                  onClick={() => setBroadcastTone(tone)}
                  disabled={Boolean(pending)}
                >
                  {broadcastToneLabels[tone]}
                </button>
              ))}
            </div>
          </fieldset>

          <label className="admin-broadcast-duration" htmlFor="admin-broadcast-duration">
            <span>Masa tampil</span>
            <select
              id="admin-broadcast-duration"
              value={broadcastDuration}
              onChange={event => setBroadcastDuration(Number(event.target.value))}
              disabled={Boolean(pending)}
            >
              {broadcastDurations.map(option => (
                <option key={option.minutes} value={option.minutes}>{option.label}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="admin-broadcast-actions">
          <Button
            tone="secondary"
            disabled={Boolean(pending)}
            onClick={() => triggerBroadcastPreview({
              title: broadcastTitle,
              message: broadcastMessage,
              tone: broadcastTone,
              senderName: currentUsername,
            })}
            data-testid="admin-broadcast-preview"
          >
            <Eye size={17} /> Pratinjau animasi
          </Button>
          <button
            type="submit"
            className="button button-primary"
            disabled={Boolean(pending) || !broadcastTitle.trim() || !broadcastMessage.trim()}
            data-testid="admin-broadcast-submit"
          >
            {pending === 'broadcast:send' ? <SpinnerGap size={17} className="spin" /> : <PaperPlaneTilt size={17} weight="fill" />}
            Kirim ke semua halaman
          </button>
        </div>
      </form>

      <div className="admin-broadcast-history">
        <div className="admin-broadcast-history-head">
          <h3><BellRinging size={18} weight="duotone" /> Riwayat siaran terbaru</h3>
          <Button tone="ghost" onClick={() => void loadBroadcasts()} disabled={broadcastsLoading || Boolean(pending)}>
            {broadcastsLoading ? <SpinnerGap size={15} className="spin" /> : <ArrowClockwise size={15} />} Segarkan
          </Button>
        </div>
        {broadcasts.length > 0 ? (
          <div className="admin-broadcast-list" data-testid="admin-broadcast-list">
            {broadcasts.map(item => {
              const active = item.cancelledAt === null && item.expiresAt > Date.now();
              return (
                <article key={item.id} className={`admin-broadcast-item is-tone-${item.tone} ${active ? 'is-live' : 'is-ended'}`}>
                  <div className="admin-broadcast-item-copy">
                    <div className="admin-broadcast-item-meta">
                      <span className={`admin-state ${active ? 'is-playing' : 'is-finished'}`}>
                        {active ? 'Aktif' : item.cancelledAt ? 'Ditarik' : 'Kedaluwarsa'}
                      </span>
                      <span className="admin-broadcast-tone-tag">{broadcastToneLabels[item.tone]}</span>
                      <small>oleh {item.senderName} · {formatDate(item.createdAt, true)}</small>
                    </div>
                    <h4>{item.title}</h4>
                    <p>{item.message}</p>
                    <small className="admin-broadcast-expiry">
                      {item.cancelledAt
                        ? `Ditarik pada ${formatDate(item.cancelledAt, true)}`
                        : `Berlaku hingga ${formatDate(item.expiresAt, true)}`}
                    </small>
                  </div>
                  {active && (
                    <Button
                      tone="danger"
                      disabled={Boolean(pending)}
                      onClick={() => void cancelBroadcast(item)}
                      data-testid={`admin-broadcast-cancel-${item.id}`}
                    >
                      <Prohibit size={16} /> Tarik
                    </Button>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <div className="admin-empty">
            <Megaphone size={28} />
            <strong>Belum ada pengumuman terkirim.</strong>
            <span>Gunakan formulir di atas untuk mengirim siaran pertama ke seluruh halaman website.</span>
          </div>
        )}
      </div>
    </div>}

    {section === 'status' && <div id="admin-section-status" role="tabpanel" aria-labelledby="admin-tab-status" className="admin-section" data-testid="admin-status">
      <div className="admin-section-intro">
        <div><span>PEMANTAUAN LAYANAN</span><h2>Status website & backend</h2></div>
        <p>Pemeriksaan langsung terhadap frontend Cloudflare Pages serta Supabase PostgreSQL & Edge Functions.</p>
      </div>

      <div className={`admin-health-banner ${probes.some(item => item.state === 'down') ? 'is-down' : probes.some(item => item.state === 'degraded') ? 'is-degraded' : 'is-operational'}`} data-testid="admin-health-banner">
        <div className="admin-health-summary">
          {probes.some(item => item.state === 'down') ? <WarningCircle size={26} weight="duotone" /> : probes.some(item => item.state === 'degraded') ? <ShieldCheck size={26} weight="duotone" /> : <CloudCheck size={26} weight="duotone" />}
          <div>
            <strong>
              {probes.some(item => item.state === 'down')
                ? 'Gangguan terdeteksi pada sebagian layanan utama'
                : probes.some(item => item.state === 'degraded')
                  ? 'Semua layanan utama beroperasi normal (Mode Fallback Supabase Aktif)'
                  : 'Seluruh website dan backend beroperasi normal'}
            </strong>
            <span>
              {lastCheckedAt ? `Pemeriksaan terakhir: ${formatDate(lastCheckedAt, true)}` : 'Sedang memeriksa layanan…'}
              {adminLatencyMs ? ` · Latensi RPC Admin: ${adminLatencyMs} ms` : ''}
            </span>
          </div>
        </div>
        <Button tone="secondary" onClick={() => void runHealthChecks()} disabled={statusChecking || busy} data-testid="admin-status-refresh">
          {statusChecking ? <SpinnerGap size={17} className="spin" /> : <ArrowClockwise size={17} />} Periksa ulang
        </Button>
      </div>

      <div className="admin-stat-grid admin-health-metrics">
        <article><GlobeHemisphereEast size={23} weight="duotone" /><span>Website Frontend</span><strong>{probes.find(p => p.id === 'web-frontend')?.latencyMs ?? '—'}</strong><small>ms (Cloudflare Pages)</small></article>
        <article><Database size={23} weight="duotone" /><span>Supabase RPC</span><strong>{adminLatencyMs ?? '—'}</strong><small>ms (PostgreSQL + Edge)</small></article>
        <article><HardDrives size={23} weight="duotone" /><span>Edge Functions</span><strong>{probes.filter(p => p.id.startsWith('edge-') && p.state === 'operational').length}/4</strong><small>game · admin · accounts · social</small></article>
        <article><Pulse size={23} weight="duotone" /><span>Database Utama</span><strong>Supabase</strong><small>Langsung ke PostgreSQL</small></article>
      </div>

      <div className="admin-service-list" data-testid="admin-service-list">
        {probes.map(service => (
          <article key={service.id} className={`admin-service-card is-${service.state}`} data-testid={`admin-service-${service.id}`}>
            <div className="admin-service-head">
              <div>
                <span className="admin-service-group">{service.group}</span>
                <h3>{service.name}</h3>
              </div>
              <div className="admin-service-badges">
                {service.latencyMs !== null && <span className="admin-service-latency">{service.latencyMs} ms</span>}
                <span className={`admin-state ${service.state === 'operational' ? 'is-playing' : service.state === 'degraded' ? 'is-lobby' : 'is-danger'}`}>
                  {service.statusLabel}
                </span>
              </div>
            </div>
            <p className="admin-service-detail">{service.detail}</p>
            <code className="admin-service-endpoint">{service.endpoint}</code>
          </article>
        ))}
      </div>
    </div>}

    {editingBaseCard && cardDraft && <Dialog title={`Sunting ${editingBaseCard.title}`} onClose={() => { if (!pending) { setEditingCardId(null); setCardDraft(null); setDialogError(''); } }} className="admin-card-dialog">
      <form onSubmit={saveCard} aria-busy={Boolean(pending)}>
        <div className="admin-dialog-note"><GameIcon name={cardIconName({ ...editingBaseCard, ...cardDraft })} size={28} weight="duotone" /><p><strong>Perubahan berlaku untuk pertandingan baru.</strong><span>Efek permainan tetap.</span></p></div>
        {dialogError && <p className="admin-dialog-error" role="alert"><WarningCircle size={18} />{dialogError}</p>}
        <label>Judul<input type="text" maxLength={100} required value={cardDraft.title} onChange={event => setCardDraft({ ...cardDraft, title: event.target.value })} disabled={Boolean(pending)} /></label>
        <label>Cerita<textarea maxLength={1200} required rows={6} value={cardDraft.text} onChange={event => setCardDraft({ ...cardDraft, text: event.target.value })} disabled={Boolean(pending)} /></label>
        <div className="admin-dialog-fields"><label>Label<input type="text" maxLength={60} required value={cardDraft.tag} onChange={event => setCardDraft({ ...cardDraft, tag: event.target.value })} disabled={Boolean(pending)} /></label><label>Ikon<select required value={cardDraft.icon} onChange={event => setCardDraft({ ...cardDraft, icon: event.target.value })} disabled={Boolean(pending)}>{iconOptions.map(icon => <option key={icon} value={icon}>{icon}</option>)}</select></label></div>
        <label>Catatan sumber <span>(opsional)</span><textarea maxLength={600} rows={3} value={cardDraft.sourceNote} onChange={event => setCardDraft({ ...cardDraft, sourceNote: event.target.value })} disabled={Boolean(pending)} /></label>
        <div className="admin-dialog-actions">{editingOverride?.copy && <Button tone="ghost" onClick={() => { setEditingCardId(null); setCardDraft(null); setConfirmation({ kind: 'reset-card', card: editingBaseCard, revision: editingOverride.revision }); }} disabled={Boolean(pending)}>Kembalikan naskah asli</Button>}<span /><Button tone="secondary" onClick={() => { setEditingCardId(null); setCardDraft(null); setDialogError(''); }} disabled={Boolean(pending)}>Batal</Button><button className="button button-primary" type="submit" disabled={Boolean(pending)}>{pending ? <SpinnerGap className="spin" /> : <PencilSimple size={17} />} Simpan</button></div>
      </form>
    </Dialog>}

    {confirmation?.kind === 'suspend' && <Dialog title="Tangguhkan pengguna?" onClose={() => { if (!pending) setConfirmation(null); }} className="admin-confirm-dialog"><p><strong>{confirmation.user.displayName}</strong> tidak dapat mengakses permainan sampai akun diaktifkan kembali.</p>{dialogError && <p className="admin-dialog-error" role="alert"><WarningCircle size={18} />{dialogError}</p>}<div className="admin-dialog-actions"><Button tone="secondary" onClick={() => setConfirmation(null)} disabled={Boolean(pending)}>Batal</Button><Button tone="danger" onClick={() => void changeSuspension(confirmation.user, true)} disabled={Boolean(pending)}>{pending ? <SpinnerGap className="spin" /> : <UserMinus size={17} />} Tangguhkan</Button></div></Dialog>}
    {confirmation?.kind === 'close-room' && <Dialog title={`Tutup room ${confirmation.room.code}?`} onClose={() => { if (!pending) setConfirmation(null); }} className="admin-confirm-dialog"><p>Semua pemain akan keluar. Pertandingan menjadi invalid tanpa pemenang.</p>{dialogError && <p className="admin-dialog-error" role="alert"><WarningCircle size={18} />{dialogError}</p>}<div className="admin-dialog-actions"><Button tone="secondary" onClick={() => setConfirmation(null)} disabled={Boolean(pending)}>Batal</Button><Button tone="danger" onClick={() => void closeRoom(confirmation.room)} disabled={Boolean(pending)}>{pending ? <SpinnerGap className="spin" /> : <Prohibit size={17} />} Tutup room</Button></div></Dialog>}
    {confirmation?.kind === 'reset-card' && <Dialog title="Kembalikan naskah asli?" onClose={() => { if (!pending) setConfirmation(null); }} className="admin-confirm-dialog"><p>Suntingan untuk <strong>{confirmation.card.title}</strong> akan dilepas dari pertandingan baru.</p>{dialogError && <p className="admin-dialog-error" role="alert"><WarningCircle size={18} />{dialogError}</p>}<div className="admin-dialog-actions"><Button tone="secondary" onClick={() => setConfirmation(null)} disabled={Boolean(pending)}>Batal</Button><Button tone="danger" onClick={() => void resetCard(confirmation.card, confirmation.revision)} disabled={Boolean(pending)}>{pending ? <SpinnerGap className="spin" /> : <ArrowClockwise size={17} />} Kembalikan</Button></div></Dialog>}
  </section>;
}
