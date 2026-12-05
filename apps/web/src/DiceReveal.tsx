import { useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle, MapPin, Robot, Sparkle, WifiSlash } from '@phosphor-icons/react';
import { getMatchTiles, movementDirection } from '../../../packages/game/src/index';
import type { GameView } from '../../../packages/game/src/types';
import { Avatar, Button, Dialog, Dice, money } from './ui';
import './dice-reveal.css';

interface Reveal {
  key: string;
  phase: 'pending' | 'result';
  playerId: string;
  name: string;
  character: number;
  dice: number[];
  mine: boolean;
  bot: boolean;
}
interface Observation { room: string; turn: number; actor: string; kind: string; version: number }
interface Props {
  game: GameView | null;
  roomCode?: string;
  myPlayerId?: string;
  botIds: string[];
  busy: boolean;
  connected: boolean;
  active: boolean;
  reduceMotion: boolean;
  onConfirm: () => Promise<unknown>;
}

/** Presentation follows authoritative dice decisions; closing never advances a turn. */
export default function DiceReveal({ game, roomCode, myPlayerId, botIds, busy, connected, active, reduceMotion, onConfirm }: Props) {
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [confirming, setConfirming] = useState(false);
  const previous = useRef<Observation | null>(null);
  const sequence = useRef('');
  const dismissed = useRef('');
  const confirmationLock = useRef(false);
  const botKey = botIds.join('|');

  useEffect(() => {
    if (!game || game.status !== 'playing' || !roomCode) {
      previous.current = null; sequence.current = ''; dismissed.current = '';
      setReveal(null);
      return;
    }
    const actor = game.players.find(player => player.id === game.decision.playerId);
    if (!actor) { setReveal(null); return; }
    const now: Observation = { room: roomCode, turn: game.turn, actor: actor.id, kind: game.decision.kind, version: game.version };
    const before = previous.current;
    const reset = !before || before.room !== roomCode || game.version < before.version || before.turn !== game.turn || before.actor !== actor.id;
    previous.current = now;
    if (reset) { sequence.current = ''; dismissed.current = ''; }
    const base = { playerId: actor.id, name: actor.name, character: actor.character, mine: actor.id === myPlayerId, bot: botIds.includes(actor.id) };
    const hasDice = game.dice.length >= 2 && game.dice.every(value => Number.isInteger(value) && value >= 1 && value <= 6);

    if (game.decision.kind === 'dice' && hasDice) {
      // Version is part of the event, so even two identical rolls get their own reveal.
      // A Main Dukun edit stays in this same event and does not reopen a closed popup.
      if (reset || before?.kind !== 'dice') {
        if (!sequence.current || before?.kind !== 'roll') sequence.current = `${roomCode}:${game.turn}:${actor.id}:dice:${game.version}`;
      }
      if (active && dismissed.current !== sequence.current) {
        setReveal({ ...base, key: sequence.current, phase: 'result', dice: [...game.dice] });
      } else setReveal(null);
      return;
    }
    if (game.decision.kind === 'roll' && game.decision.options.some(option => option.action.type === 'roll') && busy && base.mine) {
      const key = `${roomCode}:${game.turn}:${actor.id}:roll:${game.version}`;
      sequence.current = key;
      if (active && dismissed.current !== key) setReveal({ ...base, key, phase: 'pending', dice: [] });
      else setReveal(null);
      return;
    }
    setReveal(null);
  }, [roomCode, game?.version, game?.turn, game?.decision.kind, game?.decision.playerId, busy, active, myPlayerId, botKey]);

  useEffect(() => {
    if (!reveal || reveal.phase !== 'result' || reveal.mine) return;
    const timer = window.setTimeout(() => {
      dismissed.current = reveal.key;
      setReveal(current => current?.key === reveal.key ? null : current);
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [reveal?.key, reveal?.phase, reveal?.mine]);

  if (!reveal || !active) return null;
  const pending = reveal.phase === 'pending';
  const total = reveal.dice.reduce((sum, value) => sum + value, 0);
  const doubles = reveal.dice.length >= 2 && reveal.dice[0] === reveal.dice[1];
  const actor = game?.players.find(player => player.id === reveal.playerId);
  const tiles = getMatchTiles(game);
  const destination = actor && game && !pending ? tiles[((actor.position + total * movementDirection(game, actor.id)) % tiles.length + tiles.length) % tiles.length] : undefined;
  const property = destination && game?.properties[destination.id];
  const owner = game?.players.find(player => player.id === property?.ownerId);
  const destinationDetail = destination?.kind === 'property' ? property?.toll ? 'Jalan tol permanen · bayar Rp500.000'
    : property?.ownerId === actor?.id ? 'Tanahmu sendiri · bebas sewa'
    : property?.ownerId ? `Milik ${owner?.name ?? 'Negara'} · sewa ${money(destination.rents![property.level])}`
    : `Tanah tersedia · ${money(destination.price!)}`
    : destination?.kind === 'takdir' || destination?.kind === 'musibah' ? `Ambil satu kartu ${destination.kind === 'takdir' ? 'Takdir' : 'Musibah'}`
    : destination?.kind === 'pertamina' ? `Isi bensin ${total} liter × Rp16.000 = ${money(total * 16_000)}`
    : destination?.description;
  const canConfirm = !pending && reveal.mine && game?.status === 'playing' && game.decision.kind === 'dice' && game.decision.playerId === myPlayerId;
  const hasDukun = canConfirm && game.decision.options.some(option => option.action.type === 'alter_die' || option.action.type === 'set_die');
  const close = () => { dismissed.current = reveal.key; setReveal(null); };
  const confirm = () => {
    if (!canConfirm || busy || !connected || confirmationLock.current) return;
    confirmationLock.current = true; setConfirming(true);
    void onConfirm().catch(() => { /* The transport owns the error and safe retry state. */ }).finally(() => {
      confirmationLock.current = false; setConfirming(false);
    });
  };

  return <Dialog title={pending ? 'Mengundi nasib…' : reveal.mine ? 'Nasibmu sudah jatuh.' : `Giliran ${reveal.name}`} onClose={close} className="dice-reveal-dialog">
    <div data-testid="dice-reveal" data-phase={reveal.phase} data-motion={reduceMotion ? 'reduced' : 'full'} className="dice-reveal" key={`${reveal.key}-${reveal.phase}`}>
      <div className="dice-actor"><Avatar character={reveal.character} /><span><small>{reveal.bot ? <><Robot size={12} weight="duotone" /> WARGA KOMPUTER</> : 'LEMPARAN WARGA'}</small><strong>{reveal.name}</strong></span><span className="dice-round">RONDE {game?.round}</span></div>
      <div className={`dice-stage ${pending ? 'dice-stage-pending' : 'dice-stage-result'} ${doubles ? 'dice-stage-doubles' : ''}`}>
        <span className="dice-stage-label">NASIB WARGA +62</span>
        <span className="dice-stage-orbit" aria-hidden="true" />
        {!pending && <div className="dice-burst" aria-hidden="true">{Array.from({ length: 12 }, (_, index) => <i key={index} style={{ '--burst-index': index } as React.CSSProperties} />)}</div>}
        <div className={`reveal-dice-pair ${reveal.dice.length === 3 ? 'reveal-three-dice' : ''}`} aria-label={pending ? 'Menunggu hasil dadu dari server' : `Hasil dadu: ${reveal.dice.join(' dan ')}`}>
          {pending ? [0, 1].map(index => <span key={index} className={`dice-ghost dice-ghost-${index}`} aria-hidden="true"><Sparkle size={32} weight="duotone" /></span>) : reveal.dice.map((value, index) => <span className="reveal-die-seat" style={{ '--die-index': index } as React.CSSProperties} key={index}><Dice value={value} index={index} /></span>)}
        </div>
        <span className="dice-stage-bottom">{pending ? 'HASIL SEDANG DIKUNCI' : reveal.dice.length === 3 ? 'PEWARIS · 3 DADU' : '2 DADU · SATU NASIB'}</span>
      </div>
      <div className="dice-result" aria-live="polite" aria-atomic="true">
        {pending ? <><span className="dice-result-eyebrow">SEBENTAR, WARGA.</span><p>Nasib sedang diputar.<br />Hasil akan muncul setelah lemparan selesai.</p></> : <>
          <span className="dice-result-eyebrow">{doubles ? <><Sparkle size={14} weight="fill" /> DADU KEMBAR!</> : <><CheckCircle size={14} weight="duotone" /> HASIL LEMPARAN</>}</span>
          <div className="dice-total"><strong data-testid="dice-total">{total}</strong><span>langkah<span>{reveal.dice.join(' + ')} = {total}</span></span></div>
          {destination && <div className="dice-destination" data-testid="dice-destination"><MapPin size={23} weight="duotone" /><div><small>TUJUAN PION</small><strong>{destination.name}</strong><span>{destinationDetail}</span></div></div>}
          <p>{doubles ? 'Dadu kembar tidak memberi kartu tambahan. Kartu hanya di petak Takdir atau Musibah.' : reveal.mine ? 'Tujuanmu sudah terlihat. Saatnya pionmu jalan.' : `${reveal.name} bersiap melangkah.`}</p>
        </>}
      </div>
      {canConfirm && <Button className="full-width dice-confirm" data-testid="dice-confirm" data-action="confirm_dice" onClick={confirm} disabled={busy || confirming || !connected}>Jalan {total} langkah <ArrowRight size={19} /></Button>}
      {hasDukun && <p className="dice-dukun-note"><Sparkle size={14} />Punya Main Dukun? Kembali ke papan untuk mengubah dadu.</p>}
      {!connected && <p className="dice-connection-note" role="status"><WifiSlash size={16} />Menunggu koneksi. Hasil dadumu tetap tersimpan.</p>}
      <button className="text-button dice-back" onClick={close}>Kembali ke papan <ArrowRight size={14} /></button>
    </div>
  </Dialog>;
}
