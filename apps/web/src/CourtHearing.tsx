import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle, DiceFive, Gavel, LockKey, Money, WarningCircle } from '@phosphor-icons/react';
import type { GameAction, GameView } from '../../../packages/game/src/types';
import { Button, Dialog } from './ui';
import './court-hearing.css';

interface Props {
  game: GameView | null;
  roomCode?: string;
  myPlayerId?: string;
  busy: boolean;
  connected: boolean;
  active: boolean;
  reopenSignal: number;
  onAction: (action: GameAction) => Promise<unknown>;
  onOpenChange?: (open: boolean) => void;
}

const outcomes = [
  { values: '1–2', title: 'Masuk Lapas', detail: 'Separuh uang tunai disita', tone: 'danger' },
  { values: '3–4', title: 'Masuk Lapas', detail: 'Bayar denda Rp1.500.000', tone: 'warning' },
  { values: '5–6', title: 'Bebas', detail: 'Terima Rp1.000.000', tone: 'safe' },
] as const;

export function CourtOdds({ value }: { value?: number }) {
  return <div className="court-odds" role="list" aria-label="Kemungkinan putusan Pengadilan">
    {outcomes.map((outcome, index) => {
      const selected = value !== undefined && (index === 0 ? value <= 2 : index === 1 ? value >= 3 && value <= 4 : value >= 5);
      return <div key={outcome.values} role="listitem" className={`court-odds-row court-odds-${outcome.tone} ${selected ? 'court-odds-selected' : ''}`}>
        <strong>{outcome.values}</strong><span><b>{outcome.title}</b><small>{outcome.detail}</small></span>{selected && <CheckCircle size={20} weight="fill" aria-label="Putusan yang terjadi" />}
      </div>;
    })}
  </div>;
}

export function CourtVerdict({ value, outcome }: { value: number; outcome?: string }) {
  const jailed = value <= 4;
  return <section className={`court-verdict court-verdict-${jailed ? 'jailed' : 'free'}`} aria-labelledby="court-verdict-title">
    <div className="court-verdict-stamp"><span>PUTUSAN</span><strong id="court-verdict-title" data-testid="court-verdict">{jailed ? 'MASUK LAPAS' : 'BEBAS'}</strong></div>
    <CourtOdds value={value} />
    <div className="court-consequence"><Money size={22} weight="duotone" /><p><small>AKIBAT KEUANGAN</small><strong>{outcome || (jailed ? 'Biaya putusan sudah diterapkan.' : 'Hadiah putusan sudah diterapkan.')}</strong></p></div>
    <div className="court-route" aria-label={jailed ? 'Rute dari Pengadilan ke Lapas' : 'Rute keluar dari Pengadilan'}>
      <span><Gavel size={20} weight="duotone" />Pengadilan</span><ArrowRight size={20} /><span className={jailed ? 'court-route-jail' : 'court-route-free'}>{jailed ? <LockKey size={20} weight="duotone" /> : <CheckCircle size={20} weight="duotone" />}{jailed ? 'Lapas' : 'Bebas'}</span>
    </div>
    <p className="court-next-step">{jailed ? 'Saat giliranmu di Lapas dimulai, jawab kuis sejarah untuk mencoba bebas.' : 'Putusan selesai. Lanjutkan permainan saat giliranmu tiba.'}</p>
  </section>;
}

export default function CourtHearing({ game, roomCode, myPlayerId, busy, connected, active, reopenSignal, onAction, onOpenChange }: Props) {
  const [dismissed, setDismissed] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submission = useRef(false);
  const previousReopen = useRef(reopenSignal);
  const decision = game?.decision;
  const roll = decision?.options.find(option => option.action.type === 'court_roll');
  const signature = game && roomCode && myPlayerId ? `${roomCode}:${game.matchId ?? game.players.map(player => player.id).join(',')}:${game.turn}:${myPlayerId}` : '';
  const eligible = Boolean(active && game?.status === 'playing' && decision?.kind === 'court' && decision.playerId === myPlayerId && roll);
  const open = eligible && dismissed !== signature;

  useEffect(() => {
    if (previousReopen.current !== reopenSignal) { previousReopen.current = reopenSignal; setDismissed(''); }
  }, [reopenSignal]);
  useEffect(() => { setDismissed(''); submission.current = false; setSubmitting(false); }, [signature]);
  useLayoutEffect(() => { onOpenChange?.(open); return () => onOpenChange?.(false); }, [open, onOpenChange]);

  const submit = async () => {
    if (!roll || busy || submitting || submission.current || !connected) return;
    submission.current = true; setSubmitting(true);
    try { await onAction(roll.action); } catch { /* The shared connection surface reports the failure. */ }
    finally { submission.current = false; setSubmitting(false); }
  };

  if (!open) return null;
  return <Dialog title="Sebelum hakim melempar dadu." onClose={() => setDismissed(signature)} className="court-hearing-dialog">
    <div className="court-hearing" data-testid="court-hearing">
      <div className="court-hearing-intro"><Gavel size={40} weight="duotone" /><p><strong>Satu dadu menentukan putusanmu.</strong><span>Angka ini adalah vonis Pengadilan, bukan jumlah langkah pion.</span></p></div>
      <CourtOdds />
      <p className="court-hearing-note"><WarningCircle size={18} />Jika masuk Lapas, kuis kebebasan tersedia pada giliran Lapas berikutnya.</p>
      <Button className="full-width" disabled={busy || submitting || !connected} onClick={() => void submit()}><DiceFive size={19} weight="fill" />Lempar dadu Pengadilan</Button>
    </div>
  </Dialog>;
}
