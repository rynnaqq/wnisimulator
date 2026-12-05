import { useEffect, useRef, useState } from 'react';
import { ArrowRight, HandCoins, MapPin, X } from '@phosphor-icons/react';
import type { GameAction, GameView, LandingNotice as Notice } from '../../../packages/game/src/types';
import { Button, Dialog, money } from './ui';
import './landing-notice.css';

const saved = (key: string) => { try { return Number(sessionStorage.getItem(key) ?? 0); } catch { return 0; } };
const remember = (key: string, id: number) => { try { sessionStorage.setItem(key, String(id)); } catch { /* Optional presentation cursor. */ } };

export function LandingNotice({ game, roomCode, myPlayerId }: { game: GameView | null; roomCode?: string; myPlayerId?: string }) {
  const scope = game && roomCode && myPlayerId ? `wni-landings:${roomCode}:${game.matchId ?? 'legacy'}:${myPlayerId}` : '';
  const cursor = useRef({ scope: '', seen: 0 });
  const [notice, setNotice] = useState<Notice | null>(null);
  useEffect(() => {
    if (!game || !scope) { cursor.current = { scope: '', seen: 0 }; setNotice(null); return; }
    const mine = (game.landings ?? []).filter(entry => entry.playerId === myPlayerId);
    const last = mine.at(-1);
    if (cursor.current.scope !== scope) {
      cursor.current = { scope, seen: saved(scope) };
      setNotice(null);
      // Keep an active landing readable after reconnect, without replaying old turns.
      if (last && last.turn < game.turn) { cursor.current.seen = Math.max(cursor.current.seen, last.id); remember(scope, last.id); }
    }
    if (last && last.id > cursor.current.seen) {
      cursor.current.seen = last.id; remember(scope, last.id); setNotice(last);
    }
  }, [scope, game?.landings?.at(-1)?.id, game?.version, myPlayerId]);
  if (!notice || !game || !scope || cursor.current.scope !== scope) return null;
  return <div className="landing-notice" data-testid="landing-notice" role="status"><MapPin size={25} weight="duotone" /><div><small>KAMU MENDARAT DI</small><strong>{notice.tileName}</strong><p>{notice.description}</p></div><button type="button" className="icon-button" aria-label="Tutup kabar mendarat" onClick={() => setNotice(null)}><X size={18} /></button></div>;
}

export function RentConfirmation({ game, roomCode, myPlayerId, active, busy, connected, reopenSignal, onAction, onOpenChange }: {
  game: GameView | null; roomCode?: string; myPlayerId?: string; active: boolean; busy: boolean; connected: boolean;
  reopenSignal: number; onAction: (action: GameAction) => Promise<unknown>; onOpenChange: (open: boolean) => void;
}) {
  const [dismissed, setDismissed] = useState('');
  const submitting = useRef(false);
  const rent = game?.rent;
  const key = rent && game?.decision.kind === 'rent' && game.decision.playerId === myPlayerId ? `${roomCode}:${game.matchId ?? 'legacy'}:${game.turn}:${rent.tileId}:${reopenSignal}` : '';
  const open = Boolean(active && key && dismissed !== key);
  useEffect(() => { onOpenChange(open); return () => onOpenChange(false); }, [open, onOpenChange]);
  if (!open || !rent || !game) return null;
  const cash = game.players.find(player => player.id === myPlayerId)?.cash ?? 0;
  return <Dialog title="Saatnya bayar sewa." className="rent-confirmation-dialog" onClose={() => { if (!submitting.current) setDismissed(key); }}>
    <div className="rent-confirmation" data-testid="rent-confirmation"><span className="rent-symbol"><HandCoins size={44} weight="duotone" /></span><span className="rent-eyebrow">MENDARAT DI TANAH WARGA</span><h3>{rent.tileName}</h3><p>Milik <strong>{rent.ownerName}</strong></p><dl><div><dt>Tagihan sewa</dt><dd data-testid="rent-amount">{money(rent.amount)}</dd></div><div><dt>Penerima</dt><dd>{rent.creditorName}</dd></div><div><dt>Uangmu</dt><dd>{money(cash)}</dd></div></dl>
      {rent.creditorId !== rent.ownerId && <p className="rent-note">Pemilik tidak dapat menerima sewa. Pembayaran masuk ke Negara.</p>}
      {cash < rent.amount && <p className="rent-note">Uangmu belum cukup. Setelah konfirmasi, pilih aset untuk dijual atau nyatakan bangkrut.</p>}
      <Button className="full-width" disabled={busy || !connected} data-action="pay_rent" onClick={() => {
        if (submitting.current || busy || !connected) return;
        submitting.current = true;
        void onAction({ type: 'pay_rent', tileId: rent.tileId }).catch(() => {}).finally(() => { submitting.current = false; });
      }}>Konfirmasi bayar sewa <ArrowRight size={18} /></Button><p className="rent-note">Sewa wajib dibayar sebelum giliran berakhir.</p>
    </div>
  </Dialog>;
}
