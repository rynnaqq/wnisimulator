import { useEffect, useRef, useState } from 'react';
import { ArrowRight, BellRinging, DoorOpen, SpinnerGap, WarningCircle, X } from '@phosphor-icons/react';
import type { useRoomConnection } from './connection';
import { useAuth } from './Auth';
import { useSocial } from './Social';
import { Button } from './ui';
import './room-invite-notification.css';

type ClosedNotices = Record<string, number>;

function readClosed(key: string): ClosedNotices {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(key) ?? '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([, expires]) => typeof expires === 'number' && expires > Date.now()).slice(-100)) as ClosedNotices;
  } catch { return {}; }
}

export default function RoomInviteNotification({ connection, onViewInvites }: { connection: ReturnType<typeof useRoomConnection>; onViewInvites: () => void }) {
  const { session } = useAuth();
  const { state, busy, inviteAction, respondToInvite } = useSocial();
  const storageKey = `wni-invite-notices:${session?.user.id ?? 'guest'}`;
  const [closed, setClosed] = useState(() => readClosed(storageKey));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const notice = useRef<HTMLElement>(null);
  const actionLock = useRef(false);
  const pending = state.invites.filter(invite => !closed[invite.id] && invite.expiresAt > Date.now());
  const invite = pending.find(value => value.id === selectedId) ?? pending[0];
  const visible = Boolean(session && invite && !connection.room);

  useEffect(() => {
    setSelectedId(invite?.id ?? null);
    setError('');
  }, [invite?.id]);

  useEffect(() => {
    const element = notice.current;
    if (!visible || !element) return;
    const nativePopover = 'showPopover' in HTMLElement.prototype;
    if (!nativePopover) element.removeAttribute('popover');
    const synchronize = () => {
      if (!element.isConnected) return;
      const blocked = Boolean(document.querySelector('dialog[open]'));
      element.hidden = blocked;
      if (!nativePopover) return; // Fixed positioning supplies the legacy fallback.
      if (blocked) {
        if (element.matches(':popover-open')) element.hidePopover();
      } else if (!element.matches(':popover-open')) element.showPopover();
    };
    synchronize();
    const observer = new MutationObserver(synchronize);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
    return () => {
      observer.disconnect();
      if (nativePopover && element.isConnected && element.matches(':popover-open')) element.hidePopover();
    };
  }, [visible, invite?.id]);

  const closeNotice = () => {
    if (!invite) return;
    const next = Object.fromEntries(Object.entries({ ...closed, [invite.id]: invite.expiresAt }).filter(([, expires]) => expires > Date.now()).slice(-100));
    setClosed(next);
    try { sessionStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* In-memory dismissal still works with storage disabled. */ }
  };
  const respond = async (accept: boolean) => {
    if (!invite || actionLock.current || busy || connection.busy) return;
    actionLock.current = true;
    setError('');
    try {
      if (await respondToInvite(invite.id, accept)) closeNotice();
      else setError(accept ? 'Room belum bisa dimasuki. Coba lagi atau periksa room bersama pengundang.' : 'Undangan belum dapat ditolak. Coba lagi.');
    } finally { actionLock.current = false; }
  };

  if (!visible || !invite) return null;
  const joining = inviteAction?.id === invite.id && inviteAction.accept;
  const declining = inviteAction?.id === invite.id && !inviteAction.accept;
  const disabled = busy || connection.busy || connection.resuming || connection.recoveryPending;

  return <aside ref={notice} popover="manual" hidden className="room-invite-notification" data-testid="room-invite-notification" aria-label={`Undangan room dari ${invite.from.username}`}>
    <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">{invite.from.username} mengundangmu ke room {invite.roomCode}.</span>
    <header>
      <span className="invite-notice-icon"><BellRinging size={25} weight="duotone" aria-hidden="true" /></span>
      <div><span>UNDANGAN BERMAIN</span><h2><strong>{invite.from.username}</strong> mengajakmu!</h2></div>
      <button type="button" className="icon-button" disabled={busy} onClick={closeNotice} aria-label="Tutup notifikasi undangan"><X size={19} /></button>
    </header>
    <div className="invite-notice-room"><DoorOpen size={23} weight="duotone" aria-hidden="true" /><div><span>RUANG PRIVAT</span><strong>{invite.roomCode}</strong></div><span>Lobby terbuka</span></div>
    {error && <p className="invite-notice-error" role="status"><WarningCircle size={17} aria-hidden="true" />{error}</p>}
    <div className="invite-notice-actions">
      <Button disabled={disabled} onClick={() => void respond(true)}>{joining ? <SpinnerGap size={18} className="spin" /> : <ArrowRight size={18} />}Gabung room</Button>
      <Button tone="secondary" disabled={disabled} onClick={() => void respond(false)}>{declining ? <SpinnerGap size={17} className="spin" /> : <X size={17} />}Tolak</Button>
    </div>
    <footer><span>{pending.length > 1 ? `${pending.length - 1} undangan lain menunggu. Lihat di` : 'Undangan juga tersedia di'} <button type="button" disabled={busy} onClick={() => { closeNotice(); onViewInvites(); }}>Teman <ArrowRight size={12} /></button></span></footer>
  </aside>;
}
