import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { RoomClosure, RoomView, Session, ServerResponse } from '../../../packages/protocol/src/index';
import type { GameAction } from '../../../packages/game/src/types';
import { applyResumeFailure, newRequestId, SESSION_KEY } from './resume';

function readSession(): Session | null {
  try {
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    return saved && typeof saved.code === 'string' && typeof saved.token === 'string' && typeof saved.playerId === 'string' ? saved : null;
  } catch { return null; }
}

export function useSocketRoomConnection() {
  const socket = useRef<Socket | null>(null);
  const session = useRef<Session | null>(readSession());
  const [room, setRoom] = useState<RoomView | null>(null);
  const [connected, setConnected] = useState(false);
  const [resuming, setResuming] = useState(Boolean(session.current));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState<RoomClosure | null>(null);
  const roomRef = useRef<RoomView | null>(null);
  const actionLock = useRef(false);

  const closeRoom = useCallback((closure: RoomClosure) => {
    if (roomRef.current && roomRef.current.code !== closure.code) return;
    localStorage.removeItem(SESSION_KEY);
    session.current = null;
    roomRef.current = null;
    setRoom(null); setResuming(false); setError(''); setClosed(closure);
    const url = new URL(window.location.href); url.searchParams.delete('room');
    window.history.replaceState({}, '', url);
  }, []);

  const accept = useCallback((response: ServerResponse) => {
    if (response.closed) { closeRoom(response.closed); return; }
    if (response.room) {
      const previous = roomRef.current;
      const next = response.room;
      if (!(previous?.code === next.code && previous.status === 'playing' && next.status === 'playing' && previous.game && next.game && next.game.version < previous.game.version)) {
        roomRef.current = next;
        setRoom(next);
        setClosed(null);
      }
    }
    if (response.session) {
      session.current = response.session;
      localStorage.setItem(SESSION_KEY, JSON.stringify(response.session));
      const url = new URL(window.location.href);
      url.searchParams.set('room', response.session.code);
      window.history.replaceState({}, '', url);
    }
  }, [closeRoom]);

  useEffect(() => {
    const client = io({ autoConnect: true, reconnection: true, timeout: 10000 });
    socket.current = client;
    client.on('connect', () => {
      setConnected(true);
      setError('');
      if (session.current) {
        setResuming(true);
        client.timeout(12000).emit('room:resume', session.current, (timeout: Error | null, response: ServerResponse) => {
          setResuming(false);
          if (timeout) { setError('Ruang belum merespons. Coba sambungkan ulang.'); return; }
          if (response.ok || response.closed) accept(response);
          else {
            session.current = applyResumeFailure(response, session.current!, localStorage);
            if (!session.current) {
              roomRef.current = null;
              setRoom(null);
            }
            setError(response.error || 'Server belum bisa memulihkan kursimu. Kredensialmu tetap tersimpan; coba lagi.');
          }
        });
      } else setResuming(false);
    });
    client.on('disconnect', () => setConnected(false));
    client.on('connect_error', () => { setConnected(false); setResuming(false); });
    client.on('room:state', (next: RoomView) => accept({ ok: true, room: next }));
    client.on('room:error', (message: string) => setError(message));
    client.on('room:closed', (closure: RoomClosure) => closeRoom(closure));
    return () => { client.disconnect(); socket.current = null; };
  }, [accept, closeRoom]);

  const request = useCallback(async (event: string, payload?: unknown): Promise<ServerResponse> => {
    const client = socket.current;
    if (!client?.connected) throw new Error('Koneksi terputus. Tunggu tersambung sebelum melanjutkan.');
    setError('');
    setBusy(true);
    try {
      const response = await new Promise<ServerResponse>((resolve, reject) => {
        const ack = (timeout: Error | null, value: ServerResponse) => timeout ? reject(new Error('Server belum menjawab. Sambungkan ulang untuk memeriksa hasil tindakan.')) : resolve(value);
        if (payload === undefined) client.timeout(12000).emit(event, ack);
        else client.timeout(12000).emit(event, payload, ack);
      });
      accept(response);
      if (!response.ok) throw new Error(response.error || 'Tindakan belum dapat dilakukan.');
      return response;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Koneksi bermasalah. Coba lagi.';
      setError(message);
      throw cause;
    } finally { setBusy(false); }
  }, [accept]);

  const act = useCallback(async (action: GameAction) => {
    if (actionLock.current || !roomRef.current?.game) return;
    actionLock.current = true;
    try {
      await request('game:action', { requestId: newRequestId(), version: roomRef.current.game.version, action });
    } finally { actionLock.current = false; }
  }, [request]);

  const leave = useCallback(async () => {
    await request('room:leave');
    localStorage.removeItem(SESSION_KEY);
    session.current = null;
    roomRef.current = null;
    setRoom(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url);
  }, [request]);

  return { room, connected, resuming, recoveryPending: Boolean(session.current) && !room, busy, error, setError, request, act, leave, closed, clearClosed: () => setClosed(null), reconnect: () => { socket.current?.disconnect().connect(); } };
}
