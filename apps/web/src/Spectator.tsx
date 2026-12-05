import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Broadcast, Crown, Eye, SpinnerGap, WarningCircle } from '@phosphor-icons/react';
import type { SocialUser, SpectatorView } from '../../../packages/social/src/types';
import type { Card } from '../../../packages/game/src/types';
import { useAuth } from './Auth';
import Board from './Board';
import { CardCatalogProvider } from './CardCatalog';
import { invokeSocial, socialFailureMessage } from './social-api';
import { Avatar, Button, CardDetails, GameIcon, money } from './ui';
import { AdminBadge } from './AdminBadge';
import './spectator.css';

const EMPTY_COPIES = {};

/** A separate read-only feed: watching never joins, resumes, or leaves a room. */
export default function Spectator({ friend, onBack, reduceMotion = false }: { friend: SocialUser; onBack: () => void; reduceMotion?: boolean }) {
  const { session } = useAuth();
  const [view, setView] = useState<SpectatorView | null>(null);
  const [phase, setPhase] = useState<'loading' | 'live' | 'unavailable' | 'error'>('loading');
  const [error, setError] = useState('');
  const [fetching, setFetching] = useState(false);
  const [retry, setRetry] = useState(0);
  const [selectedCard, setSelectedCard] = useState<Card | null>(null);
  const pinnedMatch = useRef<string | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const userId = session?.user.id;

  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    let disposed = false;
    let running = false;
    let terminal = false;
    let timer = 0;
    if (!userId) { setView(null); setPhase('unavailable'); return; }
    const schedule = () => {
      if (!disposed && !terminal) timer = window.setTimeout(run, 2_000);
    };
    const run = async () => {
      if (disposed || running || terminal) return;
      window.clearTimeout(timer);
      if (document.visibilityState !== 'visible') { schedule(); return; }
      running = true;
      setFetching(true);
      try {
        const response = await invokeSocial('spectate', { friendId: friend.id, ...(pinnedMatch.current ? { matchId: pinnedMatch.current } : {}) });
        if (disposed) return;
        if (!response.ok) {
          if (response.code === 'INVALID_SESSION') { setView(null); setSelectedCard(null); terminal = true; }
          setError(socialFailureMessage('spectate', response)); setPhase('error');
          return;
        }
        if (response.spectator === undefined) throw new Error('Incomplete spectator response');
        const next = response.spectator;
        if (!next || next.friend.id !== friend.id || pinnedMatch.current && next.matchId !== pinnedMatch.current) {
          setView(null); setSelectedCard(null); setPhase('unavailable'); terminal = true;
          return;
        }
        pinnedMatch.current = next.matchId;
        setView(current => !current || next.revision >= current.revision ? next : current);
        setError(''); setPhase('live');
        if (next.game.status === 'finished') terminal = true;
      } catch {
        if (!disposed) { setError('Siaran belum tersambung. Periksa koneksi lalu coba lagi.'); setPhase('error'); }
      } finally { running = false; if (!disposed) setFetching(false); schedule(); }
    };
    const wake = () => { if (document.visibilityState === 'visible') void run(); };
    void run();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
    };
  }, [friend.id, userId, retry]);

  const game = view?.game;
  const current = game?.players.find(player => player.id === game.decision.playerId);
  const winner = game?.players.find(player => player.id === game.winnerId);
  return <section className="spectator-view" data-testid="spectator-view" aria-labelledby="spectator-title">
    <header className="spectator-heading">
      <button type="button" className="spectator-back" onClick={onBack}><ArrowLeft size={19} />Kembali ke teman</button>
      <div><span className="spectator-eyebrow"><Eye size={17} weight="duotone" />KURSI PENONTON</span><h1 id="spectator-title" ref={heading} tabIndex={-1}>Menonton {friend.username}</h1><p>Ikuti cerita di meja temanmu.</p></div>
      {view && <span className={`spectator-live ${phase === 'error' ? 'is-paused' : ''}`} role="status"><Broadcast size={17} weight="bold" />{phase === 'error' ? 'Menyambung ulang' : game?.status === 'finished' ? 'Selesai' : 'Langsung'}</span>}
    </header>
    {phase === 'loading' && <div className="spectator-empty" role="status"><SpinnerGap size={32} className="spin" /><h2>Membuka meja temanmu…</h2></div>}
    {phase === 'unavailable' && <div className="spectator-empty" role="status"><Eye size={36} weight="duotone" /><h2>Pertandingan sudah tidak tersedia.</h2><p>Meja telah ditutup, temanmu sudah keluar, atau akses pertemanan berubah.</p><Button tone="secondary" onClick={onBack}>Lihat daftar teman <ArrowLeft size={17} /></Button></div>}
    {phase === 'error' && <div className="spectator-error" role="status"><WarningCircle size={22} /><div><strong>Siaran belum tersambung.</strong><p>{error}{view ? ' Papan menampilkan pembaruan terakhir.' : ''}</p></div><Button tone="secondary" disabled={fetching} onClick={() => { setFetching(true); setRetry(value => value + 1); }}>Coba sambungkan lagi</Button></div>}
    {view && game && <CardCatalogProvider game={game} copies={game.cardCopies ?? EMPTY_COPIES}>
      <div className="play-layout spectator-layout">
        <div className="table-column">
          <div className="spectator-turn" role="status">{game.status === 'finished' ? <><Crown size={24} weight="duotone" /><div><span>PERTANDINGAN SELESAI</span><strong>{winner ? `${winner.name} berhasil bertahan!` : 'Meja telah selesai.'}</strong></div></> : <><Avatar character={current?.character ?? 0} /><div><span>GILIRAN WARGA</span><strong>{current?.name ?? 'Warga'} sedang bermain.</strong></div></>}<b>Ronde {game.round}</b></div>
          <Board game={game} roomCode={`spectator:${view.matchId}`} spectating onCard={setSelectedCard} reduceMotion={reduceMotion} />
          <section className="game-history"><div className="history-heading"><h2>Kabar dari papan</h2><span>Giliran {game.turn}</span></div><ol>{game.log.slice(-7).reverse().map(item => <li key={item.id} className={`log-${item.kind}`}><span className="log-mark"><GameIcon name={item.kind === 'money' ? 'money' : item.kind === 'card' ? 'takdir' : item.kind === 'danger' ? 'musibah' : 'dice'} size={15} /></span><p>{item.text}</p><span className="log-turn">#{item.turn}</span></li>)}</ol></section>
        </div>
        <aside className="spectator-sidebar" aria-label="Informasi pertandingan">
          <div className="spectator-mode"><Eye size={22} weight="duotone" /><div><strong>Mode penonton</strong><p>Kamu mengikuti permainan tanpa mengambil kursi.</p></div></div>
          <div className="game-players-heading"><h2>Warga di meja</h2><span>{game.players.filter(player => player.status === 'active').length} bertahan</span></div>
          <div className="player-list game-players">{game.players.map(player => {
            const seat = view.players.find(value => value.id === player.id);
            return <div key={player.id} className={`player-row ${player.id === current?.id ? 'player-turn' : ''} ${player.status === 'bankrupt' ? 'player-bankrupt' : ''}`} data-testid={`spectator-player-${player.id}`}>
              <Avatar character={player.character} active={player.id === current?.id && game.status === 'playing'} />
              <div className="player-identity"><strong>{player.name}{seat?.isAdmin && <AdminBadge compact />}{seat?.isBot && <small className="computer-badge">CPU</small>}</strong><span>{player.status === 'bankrupt' ? 'Bangkrut' : player.jailed ? 'Di Lapas' : player.bekasiReturn !== null ? 'Di Planet Bekasi' : `${Object.values(game.properties).filter(asset => asset.ownerId === player.id).length} sertifikat · ${player.laps} putaran`}</span></div><b className="player-cash">{money(player.cash)}</b>
            </div>;
          })}</div>
          <div className="spectator-decision"><span>DI MEJA SAAT INI</span><h3>{game.decision.title}</h3><p>{game.decision.description}</p></div>
          <p className="spectator-privacy">Kartu simpanan dan kuis pribadi tetap milik pemain. Chat room hanya untuk warga yang bermain.</p>
        </aside>
      </div>
      {selectedCard && <CardDetails card={selectedCard} onClose={() => setSelectedCard(null)} />}
    </CardCatalogProvider>}
  </section>;
}
