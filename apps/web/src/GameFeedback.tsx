import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, Check, X } from '@phosphor-icons/react';
import { useCardCatalog } from './CardCatalog';
import type { GameAction, GameFeedbackEvent, GameView } from '../../../packages/game/src/types';
import DiceReveal from './DiceReveal';
import { CourtVerdict } from './CourtHearing';
import GameActions from './GameActions';
import { Avatar, Button, Dialog, Dice, EffectText, GameIcon, cardIconName, money } from './ui';
import './game-feedback.css';

interface Props {
  game: GameView | null;
  roomCode?: string;
  myPlayerId?: string;
  botIds: string[];
  busy: boolean;
  connected: boolean;
  active: boolean;
  reduceMotion: boolean;
  host: boolean;
  onAction: (action: GameAction) => Promise<unknown>;
  onRematch: () => Promise<unknown>;
  onOwnFeedbackPendingChange?: (pending: boolean) => void;
}
interface Cursor { scope: string; version: number; status: GameView['status']; seen: number; acknowledged: number }
const read = (key: string): string | null => { try { return sessionStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: unknown) => { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* Feedback also works without storage. */ } };
const emptyCursor = (): Cursor => ({ scope: '', version: 0, status: 'playing', seen: 0, acknowledged: 0 });

/** Face-up cards and actual results are acknowledged locally, independently of server turns. */
export default function GameFeedback(props: Props) {
  const { game, roomCode, myPlayerId, active, busy, connected, onAction } = props;
  const { byId: CARD_BY_ID } = useCardCatalog();
  const [queue, setQueue] = useState<GameFeedbackEvent[]>([]);
  const pending = useRef<GameFeedbackEvent[]>([]);
  const cursor = useRef<Cursor>(emptyCursor());
  const [opponentNotices, setOpponentNotices] = useState<GameFeedbackEvent[]>([]);
  const [foreignDialog, setForeignDialog] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const submitting = useRef(false);
  const [submissionPending, setSubmissionPending] = useState(false);
  const [dismissedVictory, setDismissedVictory] = useState('');
  const scope = game && roomCode && myPlayerId ? `wni-feedback-v1:${roomCode}:${myPlayerId}:${game.matchId ?? game.players.map(player => player.id).join(',')}` : '';
  const victoryKey = `${scope}:victory`;
  const victorySignature = game?.status === 'finished' ? `${game.version}:${game.winnerId ?? 'none'}` : '';

  useEffect(() => {
    const inspect = () => {
      setForeignDialog(Boolean(document.querySelector('dialog[open]:not(.game-feedback-dialog):not(.dice-reveal-dialog)')));
      setDialogOpen(Boolean(document.querySelector('dialog[open]')));
    };
    inspect();
    const observer = new MutationObserver(inspect);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!game || !scope || !myPlayerId) {
      pending.current = []; cursor.current = emptyCursor(); setQueue([]); setOpponentNotices([]); setDismissedVictory('');
      return;
    }
    const events = game.events ?? [];
    const byEventId = new Map(events.map(event => [event.id, event]));
    const lastId = events.at(-1)?.id ?? 0;
    const memory = cursor.current;
    const newMatch = memory.scope === scope && (game.version < memory.version || (memory.status === 'finished' && game.status === 'playing'));
    if (memory.scope !== scope || newMatch) {
      let saved: { version?: number; acknowledged?: number; status?: string } | null = null;
      try { saved = JSON.parse(read(scope) ?? 'null'); } catch { /* Malformed local cursors are ignored. */ }
      const canResume = !newMatch && saved && typeof saved.version === 'number' && saved.version <= game.version && typeof saved.acknowledged === 'number' && saved.acknowledged >= 0 && saved.acknowledged <= lastId && !(saved.status === 'finished' && game.status === 'playing');
      cursor.current = { scope, version: game.version, status: game.status, seen: canResume ? saved!.acknowledged! : lastId, acknowledged: canResume ? saved!.acknowledged! : lastId };
      pending.current = [];
      setOpponentNotices([]);
      setDismissedVictory('');
      if (newMatch || (saved?.status === 'finished' && game.status === 'playing') || (saved?.version !== undefined && saved.version > game.version)) write(victoryKey, null);
      // First joining a table should not replay its history. A pending own card
      // still needs to be readable, including legacy snapshots without events.
      if (!canResume && game.status === 'playing' && game.lastCard?.playerId === myPlayerId && game.decision.playerId === myPlayerId && game.decision.options.some(option => ['effect_roll', 'resolve_card', 'shield_card', 'choose', 'select_target', 'select_property'].includes(option.action.type))) {
        pending.current.push({ id: lastId, turn: game.turn, kind: 'card_drawn', playerId: myPlayerId, cardId: game.lastCard.cardId });
      }
    }
    // An admin may cancel an unresolved card after its draw has already queued.
    // Refresh that announcement without replaying or reordering existing events.
    pending.current = pending.current.map(event => byEventId.get(event.id) ?? event);
    const incoming = events.filter(event => event.id > cursor.current.seen);
    pending.current.push(...incoming.filter(event => event.playerId === myPlayerId));
    const others = incoming.filter(event => event.playerId !== myPlayerId);
    if (others.length) setOpponentNotices(previous => [...previous, ...others].slice(-40));
    cursor.current.seen = Math.max(cursor.current.seen, lastId);
    cursor.current.version = game.version;
    cursor.current.status = game.status;
    if (!pending.current.length) cursor.current.acknowledged = cursor.current.seen;
    write(scope, { version: game.version, acknowledged: cursor.current.acknowledged, status: game.status });
    setQueue([...pending.current]);
  }, [scope, roomCode, myPlayerId, game?.version, game?.status, game?.events?.at(-1)?.id]);

  const opponentNotice = opponentNotices[0];
  const nextOpponentNotice = () => setOpponentNotices(previous => previous.slice(1));
  const acknowledge = (eventId: number, eventScope = scope) => {
    if (cursor.current.scope !== eventScope || pending.current[0]?.id !== eventId) return;
    const completed = pending.current.shift();
    if (completed) cursor.current.acknowledged = pending.current.length ? Math.max(cursor.current.acknowledged, completed.id) : cursor.current.seen;
    if (scope) write(scope, { version: cursor.current.version, acknowledged: cursor.current.acknowledged, status: cursor.current.status });
    setQueue([...pending.current]);
  };
  const act = async (action: GameAction) => {
    if (busy || !connected || submitting.current || !head) return;
    const eventId = head.id;
    const eventScope = scope;
    submitting.current = true; setSubmissionPending(true);
    try { await onAction(action); acknowledge(eventId, eventScope); } catch { /* Keep this card readable while the connection handles retries. */ }
    finally { submitting.current = false; setSubmissionPending(false); }
  };
  const dismissWin = () => { write(victoryKey, victorySignature); setDismissedVictory(victorySignature); };
  const head = queue[0];
  const rawOwnFeedbackPending = Boolean(game?.events?.some(event => event.id > cursor.current.seen && event.playerId === myPlayerId));
  const ownFeedbackPending = Boolean(head || rawOwnFeedbackPending);
  useLayoutEffect(() => { props.onOwnFeedbackPendingChange?.(ownFeedbackPending); return () => props.onOwnFeedbackPendingChange?.(false); }, [ownFeedbackPending, props.onOwnFeedbackPendingChange]);
  const show = active && !foreignDialog;
  const victorySeen = read(victoryKey) === JSON.stringify(victorySignature) || dismissedVictory === victorySignature;
  const showVictory = Boolean(show && !head && game?.status === 'finished' && victorySignature && !victorySeen);
  const person = game?.players.find(player => player.id === head?.playerId);
  const card = head?.kind === 'card_drawn' || head?.kind === 'dice_rolled' && head.cardId ? CARD_BY_ID[head.cardId!] : undefined;
  const winner = game?.players.find(player => player.id === game.winnerId);
  const canUseCard = head?.kind === 'card_drawn' && !head.blockedByAdmin && game?.status === 'playing' && game.decision.playerId === myPlayerId && game.lastCard?.cardId === head.cardId && game.decision.options.length > 0 && game.decision.kind !== 'dice';
  const noticePlayer = game?.players.find(player => player.id === opponentNotice?.playerId);
  const showOpponentNotice = active && !dialogOpen && !head && !showVictory;
  useEffect(() => {
    if (!opponentNotice || !showOpponentNotice) return;
    const timeout = window.setTimeout(() => setOpponentNotices(previous => previous.slice(1)), 5500);
    return () => clearTimeout(timeout);
  }, [opponentNotice, showOpponentNotice]);

  return <>
    <DiceReveal {...props} active={Boolean(show && !head && !showVictory)} onConfirm={() => onAction({ type: 'confirm_dice' })} />
    {show && head && <Dialog key={`${scope}-${head.id}-${head.kind}`} title={head.kind === 'card_drawn' ? card?.title ?? 'Kartu kehidupan' : head.context === 'card' ? 'Hasil dadu kartu' : head.context === 'court' ? 'Putusan Pengadilan' : 'Hasil dadu Lapas'} onClose={() => { if (!submitting.current) acknowledge(head.id); }} className={`game-feedback-dialog ${head.kind === 'card_drawn' ? `card-event-dialog ${card?.deck ?? ''}` : 'dice-event-dialog'}`}>
      {head.kind === 'card_drawn' && card ? <div data-testid="card-reveal" data-card-id={card.id} className="card-reveal">
        <div className="card-event-story">
        <div className={`card-event-art card-event-${card.deck}`}><span className="feedback-deck-label"><GameIcon name={card.deck} size={17} />KARTU {card.deck.toUpperCase()}</span><span className="card-event-emblem"><GameIcon name={cardIconName(card)} size={66} /></span><span className="feedback-tone">{card.sentiment === 'positive' ? 'KABAR BAIK' : 'TANTANGAN WARGA'}</span></div>
        <div className="feedback-player"><Avatar character={person?.character ?? 0} size="small" /><span>{person?.name ?? 'Kamu'} mendapat kartu ini</span></div>
        <p className="card-event-flavor">“{card.newsSourceIds?.length && card.text.includes('Efek permainan:') ? card.text.slice(0, card.text.indexOf('Efek permainan:')).trim() : card.text}”</p>
        {head.blockedByAdmin ? <div className="card-event-blocked" role="status"><GameIcon name="shield" size={22} /><div><strong>Kartu ini dilewati</strong><p>Perlindungan Admin Abuse membatalkan efek yang belum berjalan.</p></div></div> : <div className="card-event-effects"><h3><GameIcon name="outcome" size={18} />Akibat kartumu</h3><EffectText effects={card.effects} /></div>}
        {!canUseCard && !head.blockedByAdmin && <p className="feedback-applied"><GameIcon name="success" size={18} />{game?.ownHand.includes(card.id) ? 'Kartu tersimpan di tanganmu. Gunakan saat pilihannya tersedia.' : 'Kartu sudah terbuka. Akibatnya mengikuti keputusan di meja.'}</p>}
        </div><div className="card-event-footer">
        {canUseCard && game && <div className="card-event-actions"><h3>{game.decision.title === card.title ? 'Pilih langkahmu' : game.decision.title}</h3><GameActions options={game.decision.options} disabled={busy || !connected || submissionPending} onAction={act} /></div>}
        <Button tone="secondary" className="full-width" disabled={submissionPending} onClick={() => acknowledge(head.id)}>Kembali ke papan <ArrowRight size={18} /></Button>
        </div>
      </div> : head.kind === 'dice_rolled' ? <div data-testid="card-dice-result" data-dice-context={head.context} className="event-dice-result">
        <div className="feedback-player"><Avatar character={person?.character ?? 0} /><span><small>{head.context === 'card' ? 'LEMPARAN KARTU' : head.context === 'court' ? 'DADU PENGADILAN' : 'DADU LAPAS'}</small><strong>{person?.name}</strong></span></div>
        {card && <p className="event-card-name"><GameIcon name={card.deck} size={18} />{card.title}</p>}
        <div className="event-dice-stage">{head.values.map((value, index) => <Dice key={index} value={value} index={index} />)}</div>
        <div className="event-dice-number"><small>HASIL DADU</small><strong data-testid="event-dice-value">{head.values.join(' + ')}</strong></div>
        {head.context === 'court' ? <CourtVerdict value={head.values[0]} outcome={head.outcome} /> : <div className="event-dice-outcome"><GameIcon name="outcome" size={22} /><p>{head.outcome || 'Hasil lemparan sudah diterapkan pada permainan.'}</p></div>}
        <Button className="full-width" onClick={() => acknowledge(head.id)}>Mengerti <Check size={18} /></Button>
      </div> : null}
      {queue.length > 1 && <p className="feedback-queue-count">{queue.length - 1} kabar berikutnya menunggu</p>}
    </Dialog>}
    {showVictory && game && <Dialog title={winner?.id === myPlayerId ? 'Kamu menang!' : winner ? `${winner.name} menang!` : 'Pertandingan selesai.'} className="game-feedback-dialog victory-dialog" onClose={dismissWin}>
      <div data-testid="victory-popup" className="victory-popup">
        <div className="victory-crown"><GameIcon name="win" size={74} weight="fill" /><span aria-hidden="true">✦</span><span aria-hidden="true">✦</span></div>
        <span className="victory-eyebrow">WARGA TERAKHIR BERTAHAN</span>
        {winner ? <><Avatar character={winner.character} size="large" /><h3 data-testid="winner-name">{winner.name}</h3><p>{winner.id === myPlayerId ? 'Kamu bertahan sampai akhir. Selamat, warga!' : 'Berhasil bertahan paling lama di meja ini.'}</p></> : <p>Tidak ada warga yang berhasil bertahan.</p>}
        <div className="victory-stats"><span><small>RONDE</small><strong>{game.round}</strong></span><span><small>GILIRAN</small><strong>{game.turn}</strong></span>{winner && <span><small>SISA UANG</small><strong>{money(winner.cash)}</strong></span>}</div>
        <p className="victory-state-note">Negara tetap juara satu dalam ceritanya. {winner ? `${winner.name} adalah pemenang antarpemain.` : 'Kalian sudah berjuang bersama.'}</p>
        <Button className="full-width" onClick={dismissWin}>Lihat hasil pertandingan <ArrowRight size={18} /></Button>
        {props.host && <Button tone="secondary" className="full-width" disabled={busy || !connected} onClick={() => { void props.onRematch().then(dismissWin).catch(() => {}); }}>Main lagi bersama warga</Button>}
      </div>
    </Dialog>}
    {showOpponentNotice && opponentNotice && <div className="table-feedback-banner" data-testid="table-event-notice" role="status"><GameIcon name={opponentNotice.kind === 'card_drawn' ? CARD_BY_ID[opponentNotice.cardId]?.deck ?? 'notification' : 'dice'} size={23} /><span><strong>{noticePlayer?.name ?? 'Warga lain'}</strong>{opponentNotice.kind === 'card_drawn' ? `Mendapat ${CARD_BY_ID[opponentNotice.cardId]?.title ?? 'kartu kehidupan'}` : `Dadu ${opponentNotice.values.join(' + ')} · ${opponentNotice.outcome ?? 'hasil sudah diterapkan'}`}{opponentNotices.length > 1 && <small>{opponentNotices.length - 1} kabar berikutnya menunggu</small>}</span><button type="button" className="icon-button" aria-label="Tutup kabar warga" onClick={nextOpponentNotice}><X size={17} /></button></div>}
  </>;
}
