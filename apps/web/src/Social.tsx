import {
  createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type FormEvent, type ReactNode,
} from 'react';
import {
  ArrowRight, Broadcast, ChatCircleDots, Check, Clock, Eye, PaperPlaneTilt, SpinnerGap, UserMinus,
  UserPlus, UsersThree, WarningCircle, X,
} from '@phosphor-icons/react';
import { accountUsername } from '../../../packages/accounts/src/identity';
import type { SocialEvent, SocialResponse, SocialState, SocialUser } from '../../../packages/social/src/types';
import { useAuth } from './Auth';
import { backendConfig } from './backend-config';
import type { useRoomConnection } from './connection';
import { invokeSocial, socialFailureMessage, SocialRequestError } from './social-api';
import { Button } from './ui';
import Spectator from './Spectator';
import './social.css';

type Connection = ReturnType<typeof useRoomConnection>;

const EMPTY_STATE: SocialState = { friends: [], incoming: [], outgoing: [], invites: [], messages: [] };

interface SocialContextValue {
  state: SocialState;
  busy: boolean;
  error: string;
  roomCode: string | null;
  refresh: () => Promise<void>;
  command: (event: SocialEvent, payload?: Record<string, unknown>) => Promise<SocialResponse>;
  inviteAction: { id: string; accept: boolean } | null;
  respondToInvite: (inviteId: string, accept: boolean) => Promise<boolean>;
}

const SocialContext = createContext<SocialContextValue>({
  state: EMPTY_STATE,
  busy: false,
  error: '',
  roomCode: null,
  refresh: async () => {},
  command: async () => ({ ok: false, code: 'INVALID_SESSION' }),
  inviteAction: null,
  respondToInvite: async () => false,
});

export const useSocial = () => useContext(SocialContext);

export function SocialProvider({ connection, notify, onJoined, children }: { connection: Connection; notify?: (text: string) => void; onJoined?: () => void; children: ReactNode }) {
  const { session } = useAuth();
  const room = connection.room;
  const userId = session?.user.id ?? '';
  const roomCode = room?.code ?? null;
  const enabled = backendConfig.mode === 'supabase' && Boolean(userId);
  const [state, setState] = useState<SocialState>(EMPTY_STATE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [inviteAction, setInviteAction] = useState<SocialContextValue['inviteAction']>(null);
  const [expiryTick, setExpiryTick] = useState(0);
  const inviteLock = useRef(false);
  const currentUser = useRef(userId);
  const currentRoom = useRef(roomCode);
  const commandLock = useRef(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  currentUser.current = userId;
  currentRoom.current = roomCode;

  const serialized = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const pending = queue.current.catch(() => undefined).then(task);
    queue.current = pending;
    return pending;
  }, []);

  const acceptState = useCallback((next: SocialState, expectedUser: string, expectedRoom: string | null, preserveMessages = false) => {
    if (currentUser.current !== expectedUser || currentRoom.current !== expectedRoom) return false;
    setState(current => ({ ...next, messages: (preserveMessages ? current.messages : next.messages).slice(-50) }));
    setError('');
    return true;
  }, []);

  const refresh = useCallback(async () => {
    const expectedUser = currentUser.current;
    const expectedRoom = currentRoom.current;
    if (!enabled || !expectedUser) return;
    try {
      const response = await serialized(() => invokeSocial('state', expectedRoom ? { roomCode: expectedRoom } : undefined));
      if (currentUser.current !== expectedUser || currentRoom.current !== expectedRoom) return;
      if (response.ok && response.state) acceptState(response.state, expectedUser, expectedRoom);
      else setError(socialFailureMessage('state', response));
    } catch (failure) {
      if (currentUser.current !== expectedUser || currentRoom.current !== expectedRoom) return;
      setError(failure instanceof SocialRequestError ? failure.message : socialFailureMessage('state'));
    }
  }, [acceptState, enabled, serialized]);

  const command = useCallback(async (event: SocialEvent, payload?: Record<string, unknown>): Promise<SocialResponse> => {
    const expectedUser = currentUser.current;
    const expectedRoom = currentRoom.current;
    if (!enabled || !expectedUser) {
      const response: SocialResponse = { ok: false, code: 'INVALID_SESSION' };
      setError('Masuk dengan akun online untuk memakai fitur teman dan chat.');
      return response;
    }
    if (commandLock.current) {
      const response: SocialResponse = { ok: false, code: 'RETRYABLE' };
      setError('Tunggu tindakan sosial sebelumnya selesai.');
      return response;
    }
    commandLock.current = true;
    setBusy(true);
    setError('');
    try {
      const response = await serialized(() => invokeSocial(event, payload));
      if (currentUser.current !== expectedUser) return response;
      if (!response.ok) setError(socialFailureMessage(event, response));
      else if (response.state) {
        if (currentRoom.current === expectedRoom) {
          // Friend-only commands do not identify a room, so their response must not
          // replace an active room's message history with an unscoped empty list.
          const preservesRoomMessages = Boolean(expectedRoom && payload?.roomCode !== expectedRoom);
          acceptState(response.state, expectedUser, expectedRoom, preservesRoomMessages);
        }
        else void refresh();
      } else void refresh();
      return response;
    } catch (failure) {
      if (currentUser.current === expectedUser) {
        setError(failure instanceof SocialRequestError ? failure.message : socialFailureMessage(event));
      }
      return { ok: false, code: 'RETRYABLE' };
    } finally {
      commandLock.current = false;
      if (currentUser.current === expectedUser) setBusy(false);
    }
  }, [acceptState, enabled, refresh, serialized]);

  const respondToInvite = useCallback(async (inviteId: string, accept: boolean): Promise<boolean> => {
    const expectedUser = currentUser.current;
    const invite = state.invites.find(value => value.id === inviteId && value.expiresAt > Date.now());
    if (!enabled || !session || !invite || inviteLock.current || commandLock.current || (accept && (currentRoom.current || connection.busy || connection.resuming || connection.recoveryPending))) return false;
    const name = accountUsername(session.user);
    if (accept && !name) return false;
    inviteLock.current = true;
    setInviteAction({ id: inviteId, accept });
    try {
      if (accept) {
        await connection.request('room:join', { code: invite.roomCode, name, character: 0 });
        if (currentUser.current !== expectedUser) return false;
        notify?.(`Kamu bergabung ke room ${invite.roomCode}.`);
        onJoined?.();
        // Joining commits first. Social cleanup must never undo a successful join.
        const dismissed = await command('invite_dismiss', { inviteId });
        if (!dismissed.ok) void refresh();
        return true;
      }
      const response = await command('invite_dismiss', { inviteId });
      if (currentUser.current !== expectedUser || !response.ok) return false;
      notify?.('Undangan room ditolak.');
      return true;
    } catch {
      // Connection errors are presented by the room connection; keep the invite retryable.
      if (currentUser.current === expectedUser) void refresh();
      return false;
    } finally {
      inviteLock.current = false;
      if (currentUser.current === expectedUser) setInviteAction(null);
    }
  }, [command, connection.busy, connection.recoveryPending, connection.request, connection.resuming, enabled, notify, onJoined, refresh, session, state.invites]);

  useEffect(() => {
    const next = Math.min(...state.invites.filter(invite => invite.expiresAt > Date.now()).map(invite => invite.expiresAt));
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => setExpiryTick(value => value + 1), Math.min(2_147_483_647, Math.max(1, next - Date.now() + 1)));
    return () => window.clearTimeout(timer);
  }, [state.invites, expiryTick]);

  useEffect(() => {
    if (!enabled) {
      setState(EMPTY_STATE);
      setError('');
      setBusy(false);
      return;
    }
    // Never show messages from the room that was just left while the new state is loading.
    setState(current => ({ ...current, messages: [] }));
    let disposed = false;
    let running = false;
    let timer = 0;
    const expectedUser = userId;
    const expectedRoom = roomCode;
    const schedule = () => {
      if (disposed) return;
      timer = window.setTimeout(run, expectedRoom ? 2_000 : 5_000);
    };
    const run = async () => {
      if (disposed || running) return;
      if (document.visibilityState !== 'visible') { schedule(); return; }
      running = true;
      try { await refresh(); } finally { running = false; schedule(); }
    };
    const wake = () => {
      if (disposed || document.visibilityState !== 'visible') return;
      window.clearTimeout(timer);
      void run();
    };
    void run();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      // These captures intentionally make the stale user/room boundary explicit.
      void expectedUser;
      void expectedRoom;
    };
  }, [enabled, refresh, roomCode, userId]);

  const value = useMemo(() => ({ state: { ...state, invites: state.invites.filter(invite => invite.expiresAt > Date.now()) }, busy: busy || Boolean(inviteAction), error, roomCode, refresh, command, inviteAction, respondToInvite }), [state, busy, error, roomCode, refresh, command, inviteAction, respondToInvite, expiryTick]);
  return <SocialContext.Provider value={value}>{children}</SocialContext.Provider>;
}

export function SocialButton({ active = false, onClick }: { active?: boolean; onClick: () => void }) {
  const { state } = useSocial();
  const count = state.incoming.length + state.invites.length;
  return <button type="button" className={`social-nav-button ${active ? 'is-active' : ''}`} onClick={onClick} aria-label={count ? `Teman, ${count} pemberitahuan baru` : 'Teman'} aria-pressed={active}>
    <UsersThree size={20} weight={active ? 'fill' : 'bold'} aria-hidden="true" />
    <span>Teman</span>
    {count > 0 && <b data-testid="social-count" aria-hidden="true">{count > 99 ? '99+' : count}</b>}
  </button>;
}

export function FriendsPanel({ connection, notify, reduceMotion = false }: { connection: Connection; notify?: (text: string) => void; reduceMotion?: boolean }) {
  const { session } = useAuth();
  const { state, busy, error, refresh, command, inviteAction, respondToInvite } = useSocial();
  const [username, setUsername] = useState('');
  const [working, setWorking] = useState('');
  const [notice, setNotice] = useState('');
  const [watching, setWatching] = useState<SocialUser | null>(null);
  const onlineAccount = backendConfig.mode === 'supabase' && Boolean(session);
  const room = connection.room;
  const activeInvites = state.invites.filter(invite => invite.expiresAt > Date.now());

  const run = async (key: string, event: SocialEvent, payload: Record<string, unknown>, success: string) => {
    if (working || busy) return false;
    setWorking(key);
    setNotice('');
    try {
      const response = await command(event, payload);
      if (!response.ok) return false;
      setNotice(success);
      notify?.(success);
      return true;
    } finally { setWorking(''); }
  };
  const requestFriend = async (event: FormEvent) => {
    event.preventDefault();
    const exact = username.trim();
    if (!exact || exact.length > 24) return;
    if (await run('friend-request', 'friend_request', { username: exact }, `Permintaan pertemanan dikirim ke ${exact}.`)) setUsername('');
  };

  if (!onlineAccount) return <section className="social-panel social-unavailable" data-testid="social-panel">
    <UsersThree size={38} weight="duotone" aria-hidden="true" />
    <h2>Teman bermain ada di mode online.</h2>
    <p>Masuk dengan akun Supabase untuk menambah teman, mengirim undangan room, dan membaca chat room.</p>
  </section>;

  if (watching) return <Spectator key={`${session?.user.id}:${watching.id}`} friend={watching} reduceMotion={reduceMotion} onBack={() => {
    const previousId = watching.id;
    setWatching(null);
    requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(`[data-spectate-id="${previousId}"]`) ?? document.getElementById('friend-list-title');
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest' });
    });
  }} />;

  return <section className="social-panel" data-testid="social-panel" aria-labelledby="friends-title">
    <header className="social-heading"><div><span>LINGKARAN WARGA</span><h1 id="friends-title">Teman & undangan</h1></div><button type="button" className="social-refresh" onClick={() => void refresh()} disabled={busy} aria-label="Perbarui daftar teman"><Clock size={18} aria-hidden="true" /></button></header>
    {error && <p className="social-status social-status-error" role="status"><WarningCircle size={17} aria-hidden="true" /><span>{error}</span></p>}
    {notice && <p className="social-status" role="status"><Check size={17} aria-hidden="true" /><span>{notice}</span></p>}

    {activeInvites.length > 0 && <section className="social-section social-invites" aria-labelledby="invites-title">
      <div className="social-section-title"><h2 id="invites-title">Undangan room</h2><span>{activeInvites.length}</span></div>
      <ul>{activeInvites.map(invite => {
        const joinBusy = inviteAction?.id === invite.id && inviteAction.accept;
        return <li key={invite.id} className="social-card social-invite-card">
          <div><strong>{invite.from.username}</strong><span>mengajakmu ke room <b>{invite.roomCode}</b></span></div>
          <div className="social-card-actions">
            <Button disabled={Boolean(room) || Boolean(working) || busy || connection.busy} onClick={() => void respondToInvite(invite.id, true)}>{joinBusy ? <SpinnerGap className="spin" size={17} /> : <ArrowRight size={17} />}Gabung room</Button>
            <button type="button" className="social-icon-action" disabled={Boolean(working) || busy} onClick={() => void respondToInvite(invite.id, false)} aria-label={`Tolak undangan room dari ${invite.from.username}`}><X size={18} /></button>
          </div>
          {room && <small>Selesaikan atau keluar dari room saat ini sebelum menerima undangan.</small>}
        </li>;
      })}</ul>
    </section>}

    <section className="social-section" aria-labelledby="add-friend-title">
      <div className="social-section-title"><h2 id="add-friend-title">Tambah teman</h2></div>
      <form className="social-add-form" onSubmit={event => void requestFriend(event)}>
        <label htmlFor="friend-username">Username teman</label>
        <div><input id="friend-username" autoComplete="off" spellCheck={false} maxLength={24} value={username} onChange={event => setUsername(event.target.value)} placeholder="Tulis username persis" /><Button type="submit" disabled={Boolean(working) || !username.trim()} aria-label="Kirim permintaan pertemanan">{working === 'friend-request' ? <SpinnerGap className="spin" size={18} /> : <UserPlus size={18} />}</Button></div>
        <small>Masukkan username akun secara persis. Tidak ada pencarian pengguna publik.</small>
      </form>
    </section>

    {state.incoming.length > 0 && <section className="social-section" aria-labelledby="incoming-title">
      <div className="social-section-title"><h2 id="incoming-title">Permintaan masuk</h2><span>{state.incoming.length}</span></div>
      <ul>{state.incoming.map(person => <li className="social-person-row" key={person.id}><span className="social-avatar"><UserPlus size={18} /></span><strong>{person.username}</strong><div><button type="button" disabled={Boolean(working)} onClick={() => void run(`accept-${person.id}`, 'friend_respond', { friendId: person.id, accept: true }, `${person.username} sekarang menjadi temanmu.`)} aria-label={`Terima pertemanan ${person.username}`}><Check size={18} /></button><button type="button" disabled={Boolean(working)} onClick={() => void run(`decline-${person.id}`, 'friend_respond', { friendId: person.id, accept: false }, 'Permintaan ditolak.')} aria-label={`Tolak pertemanan ${person.username}`}><X size={18} /></button></div></li>)}</ul>
    </section>}

    <section className="social-section" aria-labelledby="friend-list-title">
      <div className="social-section-title"><h2 id="friend-list-title" tabIndex={-1}>Temanmu</h2><span>{state.friends.length}</span></div>
      {state.friends.length ? <ul>{state.friends.map(person => {
        const alreadySeated = room?.players.some(player => player.id === person.id) ?? false;
        const canInvite = Boolean(room && room.status === 'lobby' && room.players.length < 5 && !alreadySeated);
        return <li className="social-person-row social-friend-row" key={person.id}><span className="social-avatar"><UsersThree size={18} /></span><span className="social-friend-identity"><strong>{person.username}</strong>{person.playing && <small><Broadcast size={12} />Sedang bermain</small>}</span><div>{person.playing && !alreadySeated ? <button type="button" className="social-watch-button" data-spectate-id={person.id} aria-label={`Tonton permainan ${person.username}`} onClick={() => { setWatching(person); window.scrollTo({ top: 0, behavior: 'instant' }); }}><Eye size={17} weight="duotone" /><span>Tonton</span></button> : <button type="button" className="social-invite-button" disabled={!canInvite || Boolean(working)} onClick={() => room && void run(`invite-${person.id}`, 'room_invite', { friendId: person.id, roomCode: room.code }, `Undangan room dikirim ke ${person.username}.`)}>{working === `invite-${person.id}` ? <SpinnerGap className="spin" size={16} /> : <PaperPlaneTilt size={16} />}<span>{alreadySeated ? 'Sudah di room' : 'Undang'}</span></button>}<button type="button" disabled={Boolean(working)} onClick={() => void run(`remove-${person.id}`, 'friend_remove', { friendId: person.id }, `${person.username} dihapus dari daftar teman.`)} aria-label={`Hapus ${person.username} dari teman`}><UserMinus size={17} /></button></div></li>;
      })}</ul> : <div className="social-empty"><UsersThree size={29} weight="duotone" /><p>Belum ada teman di daftar.</p><span>Kirim permintaan lewat username untuk mulai bermain bersama.</span></div>}
      {state.friends.length > 0 && (!room || room.status !== 'lobby') && <p className="social-hint">Undangan dapat dikirim saat kamu berada di lobby room.</p>}
      {state.friends.some(person => person.playing) && <p className="social-hint"><Eye size={13} /> Tekan Tonton untuk mengikuti pertandingan teman yang sedang bermain.</p>}
    </section>

    {state.outgoing.length > 0 && <section className="social-section" aria-labelledby="outgoing-title"><div className="social-section-title"><h2 id="outgoing-title">Menunggu jawaban</h2><span>{state.outgoing.length}</span></div><ul>{state.outgoing.map(person => <li className="social-pending-row" key={person.id}><Clock size={16} /><span>{person.username}</span><small>tertunda</small></li>)}</ul></section>}
  </section>;
}

export function RoomChat() {
  const { session } = useAuth();
  const { state, busy, error, roomCode, command } = useSocial();
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [unread, setUnread] = useState(0);
  const listRef = useRef<HTMLOListElement>(null);
  const nearBottom = useRef(true);
  const previousIds = useRef<string[]>([]);
  const initialized = useRef(false);
  const messages = state.messages.slice(-50);
  const currentUserId = session?.user.id;

  const scrollBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const list = listRef.current;
    if (!list) return;
    list.scrollTo({ top: list.scrollHeight, behavior });
    nearBottom.current = true;
    setUnread(0);
  }, []);

  useEffect(() => {
    initialized.current = false;
    previousIds.current = [];
    nearBottom.current = true;
    setUnread(0);
    setDraft('');
  }, [roomCode]);

  useLayoutEffect(() => {
    const ids = messages.map(message => message.id);
    if (!initialized.current) {
      initialized.current = true;
      previousIds.current = ids;
      requestAnimationFrame(() => scrollBottom('auto'));
      return;
    }
    const known = new Set(previousIds.current);
    const added = ids.filter(id => !known.has(id)).length;
    previousIds.current = ids;
    if (!added) return;
    if (nearBottom.current) requestAnimationFrame(() => scrollBottom('smooth'));
    else setUnread(count => count + added);
  }, [messages, scrollBottom]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!roomCode || !body || body.length > 500 || sending) return;
    setSending(true);
    try {
      const response = await command('chat_send', { roomCode, body });
      if (response.ok) setDraft('');
    } finally { setSending(false); }
  };

  if (backendConfig.mode !== 'supabase' || !session) return <aside className="room-chat room-chat-unavailable" data-testid="room-chat"><ChatCircleDots size={28} /><p>Chat room tersedia untuk pemain yang masuk dengan akun online.</p></aside>;
  if (!roomCode) return <aside className="room-chat room-chat-unavailable" data-testid="room-chat"><ChatCircleDots size={28} /><p>Masuk ke sebuah room untuk mulai mengobrol.</p></aside>;

  return <aside className="room-chat" data-testid="room-chat" aria-labelledby="room-chat-title">
    <header><div><ChatCircleDots size={21} weight="duotone" /><h2 id="room-chat-title">Chat room</h2></div><span>{roomCode}</span></header>
    <div className="room-chat-feed">
      <ol ref={listRef} role="log" aria-live="polite" aria-relevant="additions text" aria-label="Pesan chat room" onScroll={event => {
        const node = event.currentTarget;
        nearBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 56;
        if (nearBottom.current) setUnread(0);
      }}>
        {messages.map(message => {
          const mine = message.sender.id === currentUserId;
          return <li key={message.id} className={mine ? 'is-mine' : ''}><div><strong>{mine ? 'Kamu' : message.sender.username}</strong><time dateTime={new Date(message.createdAt).toISOString()}>{new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' }).format(message.createdAt)}</time></div><p>{message.body}</p></li>;
        })}
        {!messages.length && <li className="room-chat-empty"><ChatCircleDots size={27} /><p>Belum ada pesan. Sapa warga lain di meja ini.</p></li>}
      </ol>
      {unread > 0 && <button type="button" className="room-chat-unread" onClick={() => scrollBottom()}>{unread} pesan baru <ArrowRight size={14} /></button>}
    </div>
    {error && <p className="room-chat-error" role="status"><WarningCircle size={15} />{error}</p>}
    <form onSubmit={event => void submit(event)}>
      <label htmlFor="room-chat-message">Tulis pesan</label>
      <div><textarea id="room-chat-message" rows={2} maxLength={500} value={draft} onChange={event => setDraft(event.target.value)} placeholder="Ketik untuk warga di room…" /><Button type="submit" disabled={sending || busy || !draft.trim()} aria-label="Kirim pesan">{sending ? <SpinnerGap size={19} className="spin" /> : <PaperPlaneTilt size={19} weight="fill" />}</Button></div>
      <small>{draft.length}/500</small>
    </form>
  </aside>;
}
