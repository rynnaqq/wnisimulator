import { useEffect, useState } from 'react';
import { ArrowRight, Cards, DotsThree, MapTrifold, Robot, SpinnerGap, UsersThree, WifiSlash } from '@phosphor-icons/react';
import { useCardCatalog } from './CardCatalog';
import { AdminBadge } from './AdminBadge';
import type { Card, GameAction } from '../../../packages/game/src/types';
import type { useRoomConnection } from './connection';
import GameActions, { isDiceAction } from './GameActions';
import { Avatar, Dialog, GameIcon, compact, money } from './ui';
import './mobile-controls.css';

type Connection = ReturnType<typeof useRoomConnection>;

export default function MobileControls({ connection, onCard, reduceMotion }: {
  connection: Connection;
  onCard: (card: Card) => void;
  reduceMotion: boolean;
}) {
  const { cards: CARDS } = useCardCatalog();
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 850px)').matches);
  const [sheet, setSheet] = useState<'actions' | 'table' | null>(null);
  const { room, busy, connected, act } = connection;
  const game = room?.game;
  useEffect(() => {
    const media = window.matchMedia('(max-width: 850px)');
    const change = () => { setMobile(media.matches); if (!media.matches) setSheet(null); };
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  useEffect(() => { setSheet(current => current === 'actions' ? null : current); }, [room?.code, game?.decision.playerId, game?.decision.kind]);

  if (!mobile || !room || !game || game.status !== 'playing') return null;
  const mine = game.decision.playerId === room.myPlayerId;
  const actor = room.players.find(player => player.id === game.decision.playerId);
  const me = game.players.find(player => player.id === room.myPlayerId);
  const options = game.decision.options.filter(option => option.action.type !== 'end_turn' && option.action.type !== 'alter_die');
  const more = options.length > 2 || options.some(option => Boolean(option.description)) || game.decision.options.some(option => option.action.type === 'alter_die');
  const primary = options.find(option => isDiceAction(option.action)) ?? options.find(option => option.tone === 'primary') ?? options[0];
  const quick = more ? (primary ? [primary] : []) : options;
  const disabled = busy || !connected || !actor?.connected;
  const phase = game.decision.kind === 'roll' ? (options.some(option => option.action.type === 'effect_roll') ? 'DADU KARTU' : 'DADU GERAK') : game.decision.kind === 'court' ? 'DADU PENGADILAN' : game.decision.kind === 'jail' ? 'LAPAS' : game.decision.kind === 'dice' ? 'HASIL DADU' : 'PILIH LANGKAH';
  const run = (action: GameAction) => { setSheet(null); void act(action).catch(() => {}); };

  return <>
    <section className={`mobile-controls ${mine ? 'mobile-controls-mine' : ''}`} data-testid="mobile-controls" aria-label="Kontrol cepat permainan">
      <div className="mobile-control-status">
        <Avatar character={actor?.character ?? 0} size="small" />
        <div aria-live="polite" aria-atomic="true"><span>{!connected ? 'MENYAMBUNGKAN KEMBALI' : mine ? `GILIRANMU · ${phase}` : actor?.isBot ? 'GILIRAN KOMPUTER' : 'GILIRAN WARGA'}</span><strong>{mine ? game.decision.title : actor?.name ?? 'Menunggu pemain'}</strong></div>
        <button type="button" className="mobile-wallet" aria-label="Lihat detail meja" onClick={() => setSheet('table')}><span>{me ? compact(me.cash) : 'Meja'}</span><UsersThree size={19} weight="duotone" /></button>
      </div>
      <div className="mobile-control-actions">
        <button type="button" className="mobile-board-button" aria-label="Lihat papan permainan" onClick={() => document.querySelector('.board-section')?.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' })}><MapTrifold size={23} weight="duotone" /><span>Papan</span></button>
        {mine && quick.length > 0 ? quick.map((option, index) => <button type="button" key={option.id} data-quick-action={option.action.type} className={`button mobile-quick-action ${option.tone === 'danger' ? 'button-danger' : index === 0 ? 'button-primary' : 'button-secondary'}`} disabled={disabled} onClick={() => run(option.action)}>
          {busy ? <SpinnerGap size={21} className="spin" /> : isDiceAction(option.action) ? <GameIcon name="dice" size={23} /> : <ArrowRight size={18} />}<span>{busy ? 'Memproses…' : option.label}{!busy && option.description && <small>{option.description}</small>}</span>
        </button>) : <div className="mobile-control-wait" role="status">{!connected ? <WifiSlash size={22} /> : actor?.isBot ? <Robot size={22} weight="duotone" /> : <span className="waiting-dots"><i /><i /><i /></span>}<span>{!connected ? 'Tunggu tersambung untuk melanjutkan.' : mine ? 'Giliran berlanjut otomatis…' : actor?.isBot ? 'Komputer sedang bermain.' : 'Menunggu langkah teman.'}</span></div>}
        {mine && more && <button type="button" className="mobile-more-button" aria-label="Semua pilihan giliran" onClick={() => setSheet('actions')}><DotsThree size={26} weight="bold" /><span>Pilihan</span></button>}
      </div>
    </section>
    {sheet && <Dialog title={sheet === 'actions' ? 'Pilihan giliranmu' : 'Mejamu, sekilas'} onClose={() => setSheet(null)} className="mobile-action-sheet">
      {sheet === 'actions' ? <>
        <p><strong>{game.decision.title}</strong><br />{game.decision.description}</p>
        {mine ? <GameActions options={game.decision.options} disabled={disabled} onAction={run} /> : <p>Giliran sudah berpindah ke {actor?.name}.</p>}
      </> : <>
        <p className="mobile-table-code">RUANG {room.code} <span>RONDE {game.round}</span></p>
        <div className="mobile-table-players">{game.players.map(player => <div key={player.id} className={player.id === game.decision.playerId ? 'mobile-table-active' : ''}><Avatar character={player.character} size="small" /><span>{player.name}{room.players.find(seat => seat.id === player.id)?.isAdmin && <AdminBadge compact />}{player.id === room.myPlayerId && <small>kamu</small>}{room.players.find(seat => seat.id === player.id)?.isBot && <Robot size={13} />}</span><strong>{money(player.cash)}</strong></div>)}</div>
        <div className="mobile-table-hand"><h3><Cards size={20} />Kartu simpananmu <span>{game.ownHand.length}</span></h3>{game.ownHand.length ? game.ownHand.map((id, index) => {
          const card = CARDS.find(candidate => candidate.id === id);
          return card ? <button key={`${id}-${index}`} type="button" onClick={() => { setSheet(null); onCard(card); }}><GameIcon name={card.deck} size={18} /><span>{card.title}</span><ArrowRight size={16} /></button> : null;
        }) : <p>Belum ada kartu simpanan.</p>}</div>
        <p className="mobile-table-note">Pilihan aktif tersedia langsung di bawah layar. Giliran berpindah otomatis setelah semua akibat selesai.</p>
      </>}
    </Dialog>}
  </>;
}
