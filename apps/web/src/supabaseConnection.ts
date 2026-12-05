import { useCallback, useEffect, useRef, useState } from 'react';
import type { CloudCommand } from '../../../packages/cloud/src/types';
import type { GameAction } from '../../../packages/game/src/types';
import type { RoomClosure, RoomView, ServerResponse } from '../../../packages/protocol/src/index';
import { useAuth } from './Auth';
import { supabase } from './supabase';
import { acceptProjection } from './cloud-state';
import { newRequestId } from './resume';

class TransportError extends Error {}
const pendingKey = (userId: string) => `wni-cloud-pending-v1:${userId}`;
const savePending = (userId: string, value: CloudCommand | null) => {
  try { if (value) localStorage.setItem(pendingKey(userId), JSON.stringify(value)); else localStorage.removeItem(pendingKey(userId)); } catch { /* A storage restriction must not prevent playing. */ }
};
function readPending(userId: string): CloudCommand | null {
  try {
    const value = JSON.parse(localStorage.getItem(pendingKey(userId)) || 'null');
    return value && typeof value.event === 'string' && typeof value.requestId === 'string' ? value : null;
  } catch { return null; }
}

async function invoke(command: CloudCommand): Promise<ServerResponse> {
  if (!supabase) throw new TransportError('Layanan permainan belum terhubung.');
  const { data, error } = await supabase.functions.invoke<ServerResponse>('game', { body: command, timeout: 12_000 });
  if (error) {
    // A controlled HTTP error may still carry the protocol response. Never print tokens or raw server errors.
    if (error.context instanceof Response) {
      try {
        const body = await error.context.json();
        if (typeof body?.ok === 'boolean') return body;
      } catch { /* Non-JSON platform errors use a generic message below. */ }
      if (error.context.status === 401) return { ok: false, code: 'INVALID_SESSION', error: 'Sesi login perlu diperbarui. Keluar akun lalu masuk kembali.' };
    }
    throw new TransportError('Server belum menjawab. Tindakanmu tersimpan; sambungkan ulang untuk memeriksa hasilnya.');
  }
  if (!data || typeof data.ok !== 'boolean') throw new TransportError('Jawaban server belum lengkap. Coba sambungkan ulang.');
  return data;
}

export function useSupabaseRoomConnection() {
  const { actor } = useAuth();
  const userId = actor?.id || '';
  const [room, setRoom] = useState<RoomView | null>(null);
  const [connected, setConnected] = useState(false);
  const [resuming, setResuming] = useState(true);
  const [recoveryPending, setRecoveryPending] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [closed, setClosed] = useState<RoomClosure | null>(null);
  const roomRef = useRef<RoomView | null>(null);
  const retired = useRef(new Map<string, number>());
  const pending = useRef<CloudCommand | null>(null);
  const alive = useRef(false);
  const requestLock = useRef(false);
  const syncLock = useRef(false);
  const realtime = useRef(false);
  const membershipEpoch = useRef(0);
  const lastSync = useRef(0);

  const clearRoom = useCallback(() => {
    const previous = roomRef.current;
    if (previous) retired.current.set(previous.code, previous.revision ?? 0);
    roomRef.current = null;
    setRoom(null);
    setRecoveryPending(false);
    const url = new URL(window.location.href); url.searchParams.delete('room');
    window.history.replaceState({}, '', url);
  }, []);

  const closeRoom = useCallback((closure: RoomClosure) => {
    if (roomRef.current && roomRef.current.code !== closure.code) return;
    membershipEpoch.current += 1;
    pending.current = null; savePending(userId, null);
    clearRoom();
    setError('');
    setClosed(closure);
  }, [clearRoom, userId]);

  const accept = useCallback((next: RoomView, source: 'realtime' | 'lookup' = 'realtime') => {
    if (!alive.current || !acceptProjection(roomRef.current, next, userId, retired.current.get(next.code), source)) return;
    if (source === 'lookup') retired.current.delete(next.code);
    roomRef.current = next;
    setRoom(next);
    setClosed(null);
    setRecoveryPending(false);
    const url = new URL(window.location.href); url.searchParams.set('room', next.code);
    window.history.replaceState({}, '', url);
  }, [userId]);

  const settle = useCallback((command: CloudCommand, response: ServerResponse) => {
    if (!alive.current) return;
    if (response.closed) { closeRoom(response.closed); return; }
    if (response.room) accept(response.room, 'lookup');
    if (response.ok && (command.event === 'room:leave' || command.event === 'room:abandon')) clearRoom();
  }, [accept, clearRoom, closeRoom]);

  const sync = useCallback(async (retryPending = false) => {
    if (!supabase || !userId || syncLock.current || requestLock.current) return;
    syncLock.current = true;
    const epoch = membershipEpoch.current;
    try {
      if (retryPending && pending.current) {
        const command = pending.current;
        const response = await invoke(command);
        if (!alive.current) return;
        settle(command, response);
        if (response.code === 'RETRYABLE') throw new TransportError(response.error || 'Server masih sibuk. Coba lagi.');
        pending.current = null; savePending(userId, null);
        if (!response.ok) setError(response.error || 'Tindakan belum dapat dipulihkan.');
      }
      const currentCode = roomRef.current?.code;
      const syncCommand: CloudCommand = { event: currentCode ? 'room:heartbeat' : 'room:resume', requestId: newRequestId(), ...(currentCode ? { code: currentCode } : {}) };
      const response = await invoke(syncCommand);
      if (!alive.current || epoch !== membershipEpoch.current) return;
      if (!response.ok) throw new TransportError(response.error || 'Ruang belum bisa dipulihkan.');
      setConnected(true);
      lastSync.current = Date.now();
      settle(syncCommand, response);
      if (response.closed) setRecoveryPending(false);
      else if (response.room) { /* settle validates and accepts the authoritative envelope. */ }
      else {
        if (roomRef.current) { clearRoom(); setError('Meja sudah ditutup atau kursimu sudah dilepas. Kamu bisa membuat atau bergabung ke ruang lain.'); }
        setRecoveryPending(false);
      }
    } catch (failure) {
      if (!alive.current) return;
      setConnected(false);
      setError(failure instanceof Error ? failure.message : 'Koneksi belum pulih. Coba lagi.');
    } finally {
      syncLock.current = false;
      if (alive.current) setResuming(false);
    }
  }, [clearRoom, settle, userId]);

  useEffect(() => {
    if (!supabase || !userId) { setResuming(false); setRecoveryPending(false); return; }
    alive.current = true;
    pending.current = readPending(userId);
    void sync(true);
    const onProjection = (payload: { new: unknown }) => {
      const row = payload.new as { view?: RoomView };
      if (row.view) accept(row.view);
    };
    // DELETE events are not protected by Postgres Changes RLS. Seat removal is
    // detected by authenticated heartbeats, never by subscribing to deletes.
    const channel = supabase.channel(`wni-seat-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'wni_room_views', filter: `user_id=eq.${userId}` }, onProjection)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'wni_room_views', filter: `user_id=eq.${userId}` }, onProjection)
      .subscribe(status => {
        realtime.current = status === 'SUBSCRIBED';
        if (status === 'SUBSCRIBED') void sync();
      });
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const elapsed = Date.now() - lastSync.current;
      // A closed room removes projections. Short authenticated checks surface
      // that terminal state promptly without subscribing to unprotected DELETEs.
      const snapshot = roomRef.current;
      const computerTurn = snapshot?.status === 'playing' && snapshot.players.some(p => p.isBot && p.id === snapshot.game?.decision.playerId);
      const timedQuiz = snapshot?.status === 'playing' && snapshot.game?.decision.kind === 'quiz';
      if (elapsed >= (computerTurn || timedQuiz ? 900 : snapshot ? 5_000 : realtime.current ? 25_000 : 8_000)) void sync(Boolean(pending.current));
    }, 1_000);
    const wake = () => { if (document.visibilityState === 'visible') void sync(Boolean(pending.current)); };
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      alive.current = false;
      window.clearInterval(timer);
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
      void supabase?.removeChannel(channel);
    };
  }, [accept, sync, userId]);

  const request = useCallback(async (event: string, payload?: unknown): Promise<ServerResponse> => {
    if (requestLock.current) throw new Error('Tunggu tindakan sebelumnya selesai.');
    if (pending.current) throw new Error('Tindakan sebelumnya belum terkonfirmasi. Sambungkan ulang terlebih dahulu.');
    requestLock.current = true;
    membershipEpoch.current += 1;
    setError(''); setBusy(true);
    const body = payload && typeof payload === 'object' ? { ...payload as Record<string, unknown> } : undefined;
    let code = roomRef.current?.code;
    if (event === 'room:join' && body) { code = String(body.code || ''); delete body.code; }
    if (event === 'room:create') code = undefined;
    if (body) delete body.requestId;
    const command: CloudCommand = { event, requestId: newRequestId(), ...(code ? { code } : {}), ...(body ? { payload: body } : {}) };
    pending.current = command; savePending(userId, command);
    try {
      const response = await invoke(command);
      if (!alive.current) return response;
      settle(command, response);
      if (response.code === 'RETRYABLE') throw new TransportError(response.error || 'Server sedang sibuk. Coba sambungkan ulang.');
      pending.current = null; savePending(userId, null);
      setConnected(true);
      lastSync.current = Date.now();
      if (!response.ok) throw new Error(response.error || 'Tindakan belum dapat dilakukan.');
      return response;
    } catch (failure) {
      if (alive.current) {
        if (failure instanceof TransportError) { setConnected(false); if (!roomRef.current) setRecoveryPending(true); }
        setError(failure instanceof Error ? failure.message : 'Koneksi bermasalah. Coba lagi.');
      }
      throw failure;
    } finally { requestLock.current = false; if (alive.current) setBusy(false); }
  }, [settle, userId]);

  const act = useCallback(async (action: GameAction) => {
    if (requestLock.current || !roomRef.current?.game) return;
    await request('game:action', { version: roomRef.current.game.version, action });
  }, [request]);
  const leave = useCallback(async () => { await request('room:leave'); }, [request]);
  const reconnect = useCallback(() => { setResuming(true); setError(''); void sync(true); }, [sync]);
  return { room, connected, resuming, recoveryPending, busy, error, setError, request, act, leave, reconnect, closed, clearClosed: () => setClosed(null) };
}
