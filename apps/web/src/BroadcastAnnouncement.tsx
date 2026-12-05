import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Megaphone, Sparkle, WarningCircle, X } from '@phosphor-icons/react';
import type { AdminBroadcast, BroadcastTone } from '../../../packages/admin/src/types';
import { backendConfig } from './backend-config';
import { supabase } from './supabase';
import { configureGameAudio, playGameSound } from './audio';
import { usePreferences } from './Preferences';
import { readPreference } from './preference-storage';
import { BROADCAST_PREVIEW_EVENT } from './broadcast-preview';
import './broadcast.css';

interface BroadcastRow {
  id: number;
  title: string;
  message: string;
  tone: string;
  sender_name: string;
  created_at: string;
  expires_at: string;
  cancelled_at: string | null;
}

export interface BroadcastItem extends AdminBroadcast {
  preview?: boolean;
}

const DISMISSED_KEY = 'wni-dismissed-broadcasts-v1';
const DROP_IMPACT_MS = 350;
const UNFOLD_AT_MS = 940;
const CLOSE_DURATION_MS = 300;

function normalizeTone(value: string): BroadcastTone {
  return value === 'highlight' || value === 'warning' ? value : 'info';
}

function rowToBroadcast(row: BroadcastRow): BroadcastItem | null {
  if (!row || !Number.isSafeInteger(Number(row.id))) return null;
  const createdAt = Date.parse(row.created_at);
  const expiresAt = Date.parse(row.expires_at);
  const cancelledAt = row.cancelled_at ? Date.parse(row.cancelled_at) : null;
  if (!Number.isFinite(createdAt) || !Number.isFinite(expiresAt)) return null;
  return {
    id: Number(row.id),
    title: String(row.title || ''),
    message: String(row.message || ''),
    tone: normalizeTone(row.tone),
    senderName: String(row.sender_name || 'Admin'),
    createdAt,
    expiresAt,
    cancelledAt: cancelledAt !== null && Number.isFinite(cancelledAt) ? cancelledAt : null,
  };
}

function readDismissed(): Set<number> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(DISMISSED_KEY) || '[]');
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is number => Number.isSafeInteger(item)));
  } catch {
    return new Set();
  }
}

function rememberDismissed(id: number) {
  if (id <= 0) return;
  try {
    const next = [...readDismissed(), id].slice(-50);
    localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
  } catch { /* Ignore storage restrictions. */ }
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return readPreference('wni-reduced-motion') === 'true'
    || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function formatTime(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' }).format(new Date(timestamp));
  } catch {
    return '';
  }
}

function AnimatedBell({ ringing }: { ringing: boolean }) {
  return (
    <span className={`broadcast-bell-rig ${ringing ? 'is-ringing' : 'is-settled'}`} aria-hidden="true">
      <svg className="broadcast-bell-waves" viewBox="0 0 88 64" fill="none">
        <path className="broadcast-wave wave-l1" d="M19 22 C13 27 13 37 19 42" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        <path className="broadcast-wave wave-l2" d="M12 16 C4 24 4 40 12 48" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        <path className="broadcast-wave wave-r1" d="M69 22 C75 27 75 37 69 42" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        <path className="broadcast-wave wave-r2" d="M76 16 C84 24 84 40 76 48" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      <svg className="broadcast-bell-svg" viewBox="0 0 48 48" fill="none">
        <g className="broadcast-bell-clapper">
          <circle cx="24" cy="39.5" r="4.2" fill="currentColor" opacity="0.88" />
        </g>
        <g className="broadcast-bell-body">
          <path d="M24 6.5V10" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
          <path
            d="M24 10C16.8 10 12 15.2 12 22.4V28.3C12 30.2 10.9 32 9.2 33.1L8.4 33.6C7.6 34.1 8 35.4 9 35.4H39C40 35.4 40.4 34.1 39.6 33.6L38.8 33.1C37.1 32 36 30.2 36 28.3V22.4C36 15.2 31.2 10 24 10Z"
            fill="currentColor"
          />
          <path d="M17.5 18.5C18.3 15.6 20.5 13.8 23.5 13.5" stroke="#fffdf7" strokeWidth="2.2" strokeLinecap="round" opacity="0.65" />
        </g>
      </svg>
    </span>
  );
}

const toneMeta: Record<BroadcastTone, { label: string; Icon: typeof Megaphone }> = {
  info: { label: 'PENGUMUMAN ADMIN', Icon: Megaphone },
  highlight: { label: 'PENGUMUMAN PENTING', Icon: Sparkle },
  warning: { label: 'PERINGATAN ADMIN', Icon: WarningCircle },
};

export default function BroadcastAnnouncement() {
  const { muted, volume } = usePreferences();
  const [current, setCurrent] = useState<BroadcastItem | null>(null);
  const [phase, setPhase] = useState<'idle' | 'dropping' | 'open' | 'closing'>('idle');
  const queueRef = useRef<BroadcastItem[]>([]);
  const currentRef = useRef<BroadcastItem | null>(null);
  const dismissedRef = useRef<Set<number>>(readDismissed());
  const timersRef = useRef<number[]>([]);
  const realtimeReadyRef = useRef(false);
  currentRef.current = current;

  useEffect(() => {
    configureGameAudio({ muted, volume });
  }, [muted, volume]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  }, []);

  const present = useCallback((item: BroadcastItem) => {
    clearTimers();
    setCurrent(item);
    if (prefersReducedMotion()) {
      setPhase('open');
      playGameSound('broadcast-bell');
      return;
    }
    setPhase('dropping');
    timersRef.current.push(
      window.setTimeout(() => playGameSound('broadcast-bell'), DROP_IMPACT_MS),
      window.setTimeout(() => setPhase('open'), UNFOLD_AT_MS),
    );
  }, [clearTimers]);

  const closeCurrent = useCallback((remember = true) => {
    const active = currentRef.current;
    if (!active) return;
    clearTimers();
    if (remember && !active.preview) {
      dismissedRef.current.add(active.id);
      rememberDismissed(active.id);
    }
    if (prefersReducedMotion()) {
      const next = queueRef.current.shift() ?? null;
      if (next) present(next);
      else {
        setCurrent(null);
        setPhase('idle');
      }
      return;
    }
    setPhase('closing');
    timersRef.current.push(window.setTimeout(() => {
      const next = queueRef.current.shift() ?? null;
      if (next) present(next);
      else {
        setCurrent(null);
        setPhase('idle');
      }
    }, CLOSE_DURATION_MS));
  }, [clearTimers, present]);

  const enqueue = useCallback((item: BroadcastItem, interrupt = false) => {
    if (item.cancelledAt !== null || item.expiresAt <= Date.now()) return;
    if (!item.preview && dismissedRef.current.has(item.id)) return;
    const active = currentRef.current;
    if (active && !active.preview && active.id === item.id) return;
    if (queueRef.current.some(queued => queued.id === item.id)) return;
    if (!active || interrupt) {
      present(item);
      return;
    }
    queueRef.current.push(item);
  }, [present]);

  useEffect(() => {
    const onPreview = (event: Event) => {
      const detail = (event as CustomEvent<BroadcastItem>).detail;
      if (!detail) return;
      enqueue(detail, true);
    };
    window.addEventListener(BROADCAST_PREVIEW_EVENT, onPreview);
    return () => window.removeEventListener(BROADCAST_PREVIEW_EVENT, onPreview);
  }, [enqueue]);

  useEffect(() => {
    if (!current || phase === 'closing') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeCurrent(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [current, phase, closeCurrent]);

  useEffect(() => {
    if (!current) return;
    const remaining = current.expiresAt - Date.now();
    if (remaining <= 0) {
      closeCurrent(false);
      return;
    }
    const timer = window.setTimeout(() => closeCurrent(false), Math.min(remaining, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [current, closeCurrent]);

  useEffect(() => {
    if (backendConfig.mode !== 'supabase' || !supabase) return;
    const client = supabase;
    let alive = true;

    const fetchActive = async () => {
      try {
        const nowIso = new Date().toISOString();
        const { data, error } = await client
          .from('wni_broadcasts')
          .select('id,title,message,tone,sender_name,created_at,expires_at,cancelled_at')
          .is('cancelled_at', null)
          .gt('expires_at', nowIso)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .limit(3);
        if (!alive || error || !Array.isArray(data)) return;
        const unseen = data
          .map(row => rowToBroadcast(row as BroadcastRow))
          .filter((item): item is BroadcastItem => item !== null && !dismissedRef.current.has(item.id));
        if (unseen[0]) enqueue(unseen[0], false);
      } catch { /* Never interrupt gameplay if broadcast lookup fails transiently. */ }
    };

    void fetchActive();

    const channel = client
      .channel('wni-broadcasts-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'wni_broadcasts' }, payload => {
        if (!alive) return;
        const next = rowToBroadcast(payload.new as BroadcastRow);
        if (next) enqueue(next, true);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'wni_broadcasts' }, payload => {
        if (!alive) return;
        const updated = rowToBroadcast(payload.new as BroadcastRow);
        if (!updated || updated.cancelledAt === null) return;
        queueRef.current = queueRef.current.filter(item => item.id !== updated.id);
        if (currentRef.current && currentRef.current.id === updated.id) closeCurrent(false);
      })
      .subscribe(status => {
        realtimeReadyRef.current = status === 'SUBSCRIBED';
      });

    const fallbackPoll = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !realtimeReadyRef.current) void fetchActive();
    }, 60_000);

    const onVisible = () => {
      if (document.visibilityState === 'visible' && !realtimeReadyRef.current) void fetchActive();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      alive = false;
      window.clearInterval(fallbackPoll);
      document.removeEventListener('visibilitychange', onVisible);
      void client.removeChannel(channel);
      clearTimers();
    };
  }, [clearTimers, closeCurrent, enqueue]);

  if (!current || phase === 'idle') return null;

  const { label, Icon } = toneMeta[current.tone];
  const isDropping = phase === 'dropping';
  const isClosing = phase === 'closing';

  return (
    <div
      className={`broadcast-stage broadcast-tone-${current.tone} is-${phase}`}
      data-testid="broadcast-announcement"
      data-phase={phase}
      role="region"
      aria-label="Pengumuman dari admin"
    >
      {isDropping ? (
        <button
          type="button"
          className="broadcast-drop-pill"
          onClick={() => { clearTimers(); setPhase('open'); }}
          aria-label={`Pengumuman baru dari ${current.senderName}: ${current.title}. Ketuk untuk membuka.`}
        >
          <span className="broadcast-ripple broadcast-ripple-1" aria-hidden="true" />
          <span className="broadcast-ripple broadcast-ripple-2" aria-hidden="true" />
          <span className="broadcast-bell-medal">
            <AnimatedBell ringing />
          </span>
        </button>
      ) : (
        <article
          className={`broadcast-card ${isClosing ? 'is-closing' : 'is-open'}`}
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <span className="broadcast-card-sheen" aria-hidden="true" />
          <div className="broadcast-card-top">
            <span className="broadcast-bell-badge">
              <AnimatedBell ringing={false} />
            </span>
            <div className="broadcast-meta">
              <span className="broadcast-eyebrow">
                <Icon size={13} weight="fill" aria-hidden="true" />
                {label}
                {current.preview && <b className="broadcast-preview-chip">PRATINJAU</b>}
              </span>
              <span className="broadcast-sender">
                dari <strong>{current.senderName}</strong> · {formatTime(current.createdAt)}
              </span>
            </div>
            <button
              type="button"
              className="broadcast-close"
              onClick={() => closeCurrent(true)}
              aria-label="Tutup pengumuman"
            >
              <X size={18} weight="bold" />
            </button>
          </div>

          <div className="broadcast-body">
            <h2>{current.title}</h2>
            <p>{current.message}</p>
          </div>

          <div className="broadcast-footer">
            <span className="broadcast-live-dot">
              <i aria-hidden="true" />
              Siaran langsung WNI Simulator
            </span>
            <button
              type="button"
              className="broadcast-ack"
              onClick={() => closeCurrent(true)}
            >
              <Check size={15} weight="bold" aria-hidden="true" />
              Mengerti
            </button>
          </div>
        </article>
      )}
    </div>
  );
}
