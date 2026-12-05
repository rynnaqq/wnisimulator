import { lazy, Suspense, useEffect, useState } from 'react';
import { ArrowRight, BookOpen, Cards, Check, DiceFive, GearSix, LockKey, SpeakerHigh, SpeakerSlash, SquaresFour, WarningCircle, WifiHigh, WifiSlash, X, SealWarning, FlagCheckered, ShieldCheck } from '@phosphor-icons/react';
import type { Card, GameAction } from '../../../packages/game/src/types';
import { useRoomConnection } from './connection';
import Board from './Board';
import GameFeedback from './GameFeedback';
import RoomPanel from './RoomPanel';
import MobileControls from './MobileControls';
import AdminAbuse from './AdminAbuse';
import JailQuiz from './JailQuiz';
import CourtHearing from './CourtHearing';
import { LandingNotice, RentConfirmation } from './LandingNotice';
import { FriendsPanel, SocialButton, SocialProvider } from './Social';
import RoomInviteNotification from './RoomInviteNotification';
import { Library, Rules } from './Library';
import { Avatar, Button, CardDetails, Dialog, GameIcon } from './ui';
import { AccountButton, useAuth } from './Auth';
import { CardCatalogProvider } from './CardCatalog';
import { AppearanceSettings, ThemeToggle, usePreferences } from './Preferences';
import { readPreference, savePreference } from './preference-storage';
import { useGameAudio } from './useGameAudio';
import { playSoundPreview } from './audio';
const AdminPanel = lazy(() => import('./AdminPanel').then(module => ({ default: module.AdminPanel })));
const EMPTY_COPIES = {};

export default function App() {
  const connection = useRoomConnection();
  const auth = useAuth();
  const [tab, setTab] = useState<'play' | 'cards' | 'rules' | 'friends' | 'admin'>('play');
  const [selectedCard, setSelectedCard] = useState<Card | null>(null);
  const [settings, setSettings] = useState(false);
  const [abuseOpen, setAbuseOpen] = useState(false);
  const [jailQuizOpen, setJailQuizOpen] = useState(false);
  const [courtHearingOpen, setCourtHearingOpen] = useState(false);
  const [ownFeedbackPending, setOwnFeedbackPending] = useState(false);
  const [courtReopen, setCourtReopen] = useState(0);
  const [rentOpen, setRentOpen] = useState(false);
  const [rentReopen, setRentReopen] = useState(0);
  const { muted, setMuted, volume, setVolume } = usePreferences();
  const [reduceMotion, setReduceMotion] = useState(() => readPreference('wni-reduced-motion') === 'true');
  const [systemMotion, setSystemMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [toast, setToast] = useState('');
  const game = connection.room?.game || null;
  useGameAudio({ game, roomCode: connection.room?.code, myPlayerId: connection.room?.myPlayerId, muted, volume, active: tab === 'play' && !settings && !connection.closed });
  const myPlayer = connection.room?.players.find(p => p.id === connection.room?.myPlayerId);
  const canUseAbuse = auth.isAdmin && Boolean(myPlayer) && game?.status === 'playing' && game.players.some(player => player.id === connection.room?.myPlayerId && player.status === 'active');
  const effectiveReducedMotion = reduceMotion || systemMotion;
  const turnPlayer = game?.players.find(p => p.id === game.decision.playerId);
  const myTurn = game?.decision.playerId === connection.room?.myPlayerId;
  const activeTableCode = tab === 'play' && game?.status === 'playing' ? connection.room?.code : undefined;
  const ownJailFlow = Boolean(game && connection.room?.myPlayerId && (game.jailQuiz?.playerId === connection.room.myPlayerId || game.decision.playerId === connection.room.myPlayerId && (game.decision.kind === 'jail' || game.decision.kind === 'quiz') || game.jailQuizResult?.playerId === connection.room.myPlayerId && (game.jailQuizResult.outcome === 'correct' || game.jailQuizResult.exhausted)));
  const ownCourtFlow = Boolean(game && connection.room?.myPlayerId && game.decision.playerId === connection.room.myPlayerId && game.decision.kind === 'court');
  const ownRentFlow = Boolean(game?.rent && game.decision.kind === 'rent' && game.decision.playerId === connection.room?.myPlayerId);
  const tableConnection = ownCourtFlow || ownRentFlow ? { ...connection, act: async (action: GameAction) => {
    if (ownCourtFlow && action.type === 'court_roll') { setCourtReopen(value => value + 1); return; }
    if (ownRentFlow && action.type === 'pay_rent') { setRentReopen(value => value + 1); return; }
    return connection.act(action);
  } } : connection;
  useEffect(() => { if (tab === 'admin' && !auth.isAdmin) setTab('play'); }, [tab, auth.isAdmin]);
  useEffect(() => { setAbuseOpen(false); }, [connection.room?.code, tab]);
  useEffect(() => {
    if (!game || connection.closed || !canUseAbuse) setAbuseOpen(false);
  }, [canUseAbuse, game?.status, connection.closed]);
  useEffect(() => {
    if (!ownJailFlow && !ownCourtFlow && !ownRentFlow) return;
    setTab('play'); setSettings(false); setSelectedCard(null); setAbuseOpen(false);
  }, [ownJailFlow, ownCourtFlow, ownRentFlow, game?.jailQuiz?.id, game?.jailQuizResult?.id]);

  useEffect(() => { savePreference('wni-reduced-motion', String(reduceMotion)); }, [reduceMotion]);
  useEffect(() => {
    if (activeTableCode && window.matchMedia('(max-width: 850px)').matches) window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [activeTableCode]);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setSystemMotion(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(''), 5000); return () => clearTimeout(timer); }, [toast]);
  const changeTab = (next: typeof tab) => { setTab(next); window.scrollTo({ top: 0, behavior: 'instant' }); };

  return <SocialProvider key={auth.actor?.id ?? 'guest'} connection={connection} notify={setToast} onJoined={() => changeTab('play')}><CardCatalogProvider game={game} copies={game ? game.cardCopies ?? EMPTY_COPIES : auth.cardCopies}><div className={`app ${tab === 'play' && game?.status === 'playing' ? 'app-playing' : ''}`} data-reduced-motion={effectiveReducedMotion || undefined}>
    <a className="skip-link" href="#main">Langsung ke permainan</a>
    <header className="masthead"><div className="masthead-inner">
      <button className="brand" onClick={() => changeTab('play')} aria-label="WNI Simulator, kembali ke meja"><span className="brand-die"><DiceFive size={32} weight="fill" /></span><span><b>WNI<span className="brand-dot">.</span></b><small>SIMULATOR</small></span></button>
      <nav className="main-nav" aria-label="Navigasi utama"><button className={tab === 'play' ? 'nav-active' : ''} onClick={() => changeTab('play')} aria-current={tab === 'play' ? 'page' : undefined}><SquaresFour size={19} weight={tab === 'play' ? 'fill' : 'regular'} /><span>Meja bermain</span></button><button className={tab === 'cards' ? 'nav-active' : ''} onClick={() => changeTab('cards')} aria-current={tab === 'cards' ? 'page' : undefined}><Cards size={19} weight={tab === 'cards' ? 'fill' : 'regular'} /><span>Kartu kehidupan</span></button><button className={tab === 'rules' ? 'nav-active' : ''} onClick={() => changeTab('rules')} aria-current={tab === 'rules' ? 'page' : undefined}><BookOpen size={19} weight={tab === 'rules' ? 'fill' : 'regular'} /><span>Cara main</span></button><SocialButton active={tab === 'friends'} onClick={() => changeTab('friends')} />{auth.isAdmin && <button className={tab === 'admin' ? 'nav-active' : ''} onClick={() => changeTab('admin')} aria-current={tab === 'admin' ? 'page' : undefined}><ShieldCheck size={19} weight="duotone" /><span>Admin</span></button>}</nav>
      <div className="header-tools"><span className={`connection-status ${connection.connected ? 'is-connected' : ''}`} title={connection.connected ? 'Terhubung ke server permainan' : 'Menyambungkan ke server'}>{connection.connected ? <WifiHigh size={16} /> : <WifiSlash size={16} />}<span>{connection.connected ? 'Terhubung' : 'Menghubungkan'}</span></span><div className="preference-tools"><ThemeToggle /><button className="icon-button sound-toggle" onClick={() => setMuted(!muted)} aria-label={muted ? 'Aktifkan suara' : 'Matikan suara'} aria-pressed={!muted}>{muted ? <SpeakerSlash size={20} /> : <SpeakerHigh size={20} />}</button><button className="icon-button" onClick={() => setSettings(true)} aria-label="Pengaturan"><GearSix size={21} /></button></div><AccountButton beforeSignOut={connection.room ? connection.leave : undefined} />{myPlayer && <span className="header-avatar"><Avatar character={myPlayer.character} /></span>}</div>
    </div></header>
    <main id="main" className="main-content">
      {tab === 'play' ? <>
        <div className="play-heading"><div><h1>{game?.status === 'finished' ? 'Bertahan itu prestasi.' : game?.stopActive ? 'Selamat datang di realita.' : connection.room ? 'Satu meja. Banyak cerita.' : 'Giliran hidupmu.'}</h1><p>{connection.room ? 'Aset bisa berpindah. Pertemanan semoga tetap utuh.' : 'Jangan cuma cari kaya. Cari cara bertahan.'}</p></div><div className="play-facts"><span><GameIcon name="community" size={17} />2–5 pemain</span><span><LockKey size={16} />Ruang privat</span></div></div>
        {!connection.connected && connection.room && <div className="offline-banner" role="status"><WifiSlash size={21} /><div><strong>Koneksimu sedang istirahat.</strong><span>Kursi dan progres tersimpan. Tunggu tersambung untuk melanjutkan.</span></div><Button tone="secondary" onClick={connection.reconnect}>Coba lagi</Button></div>}
        <div className="play-layout"><div className="table-column">
          {game && game.status === 'playing' && turnPlayer && <div className={`turn-banner ${myTurn ? 'turn-banner-mine' : ''}`} key={`${game.turn}-${turnPlayer.id}`}><Avatar character={turnPlayer.character} /><div><span>{myTurn ? 'SAATNYA KAMU BERAKSI' : 'GILIRAN WARGA'}</span><strong>{myTurn ? 'Giliranmu. Tentukan nasib.' : `${turnPlayer.name} sedang bermain.`}</strong></div><span className="turn-round"><FlagCheckered size={16} weight="duotone" />Ronde {game.round}</span></div>}
          {game && <AdminAbuse game={game} myPlayerId={connection.room?.myPlayerId} canManage={canUseAbuse} busy={connection.busy} connected={connection.connected} open={abuseOpen} onOpenChange={setAbuseOpen} onAction={async action => {
            try { return await connection.request('game:admin-abuse', { version: game.version, action }); }
            catch (failure) { void auth.refreshAccess(); throw failure; }
          }} />}
          <LandingNotice game={game} roomCode={connection.room?.code} myPlayerId={connection.room?.myPlayerId} />
          <Board game={game} myPlayerId={connection.room?.myPlayerId} roomCode={connection.room?.code} onCard={setSelectedCard} reduceMotion={effectiveReducedMotion} rolling={connection.busy && game?.decision.kind === 'roll'} />
          {game ? <section className="game-history"><div className="history-heading"><h2>Kabar dari papan</h2><span data-testid="turn-counter">Giliran {game.turn}</span></div><ol>{game.log.slice(-7).reverse().map(item => <li key={item.id} className={`log-${item.kind}`}><span className="log-mark"><GameIcon name={item.kind === 'money' ? 'money' : item.kind === 'card' ? 'takdir' : item.kind === 'danger' ? 'musibah' : 'dice'} size={15} /></span><p>{item.text}</p><span className="log-turn">#{item.turn}</span></li>)}</ol><span className="sr-only" aria-live="polite">{game.log.at(-1)?.text}</span></section> : <div className="table-note"><span><GameIcon name="shield" size={20} /></span><p><strong>Hidup boleh penuh kejutan.</strong> Aturan mainnya tetap jelas.</p><button className="text-button" onClick={() => changeTab('rules')}>Kenali permainan <ArrowRight size={15} /></button></div>}
        </div><RoomPanel connection={tableConnection} onCard={setSelectedCard} onRules={() => changeTab('rules')} notify={setToast} /></div>
      </> : tab === 'cards' ? <Library onCard={setSelectedCard} /> : tab === 'friends' ? <FriendsPanel connection={connection} notify={setToast} reduceMotion={effectiveReducedMotion} /> : tab === 'admin' ? auth.isAdmin && <Suspense fallback={<p role="status">Menyiapkan panel admin…</p>}><AdminPanel onAccessLost={() => { changeTab('play'); void auth.refreshAccess(); }} onCardsChanged={() => void auth.refreshAccess()} /></Suspense> : <Rules onPlay={() => changeTab('play')} />}
    </main>
    <footer className="footer"><div><span className="little-flag"><i /><i /></span><p>Dibuat untuk warga yang masih mencoba.</p></div><span>Rekreasi web dari permainan Hecticholic Studio<span className="footer-separator">·</span><button onClick={() => changeTab('rules')}>Tentang edisi ini</button></span></footer>
    <RoomInviteNotification key={auth.actor?.id ?? 'guest'} connection={connection} onViewInvites={() => changeTab('friends')} />
    {connection.error && <div className="toast toast-error" role="alert"><WarningCircle size={23} /><span>{connection.error}</span><button onClick={() => connection.setError('')} aria-label="Tutup pesan kesalahan"><X size={18} /></button></div>}
    {toast && !connection.error && <div className="toast" role="status"><Check size={22} /><span>{toast}</span><button onClick={() => setToast('')} aria-label="Tutup pemberitahuan"><X size={18} /></button></div>}
    {tab === 'play' && game?.status === 'playing' && !connection.closed && <MobileControls connection={tableConnection} onCard={setSelectedCard} reduceMotion={effectiveReducedMotion} />}
    {!connection.closed && <RentConfirmation game={game} roomCode={connection.room?.code} myPlayerId={connection.room?.myPlayerId} busy={connection.busy} connected={connection.connected} active={tab === 'play' && !settings && !selectedCard && !abuseOpen && !ownFeedbackPending && !courtHearingOpen && !jailQuizOpen} reopenSignal={rentReopen} onAction={connection.act} onOpenChange={setRentOpen} />}
    {!connection.closed && <CourtHearing game={game} roomCode={connection.room?.code} myPlayerId={connection.room?.myPlayerId} busy={connection.busy} connected={connection.connected} active={tab === 'play' && !settings && !selectedCard && !abuseOpen && !ownFeedbackPending && !rentOpen} reopenSignal={courtReopen} onAction={connection.act} onOpenChange={setCourtHearingOpen} />}
    <GameFeedback game={game} roomCode={connection.room?.code} myPlayerId={connection.room?.myPlayerId} botIds={connection.room?.players.filter(player => 'isBot' in player && player.isBot === true).map(player => player.id) || []} busy={connection.busy} connected={connection.connected} active={tab === 'play' && !settings && !selectedCard && !connection.closed && !abuseOpen && !rentOpen && !courtHearingOpen && (!jailQuizOpen || ownFeedbackPending)} reduceMotion={effectiveReducedMotion} host={connection.room?.hostId === connection.room?.myPlayerId} onAction={connection.act} onRematch={() => connection.request('room:rematch')} onOwnFeedbackPendingChange={setOwnFeedbackPending} />
    {!connection.closed && <JailQuiz game={game} roomCode={connection.room?.code} myPlayerId={connection.room?.myPlayerId} busy={connection.busy} connected={connection.connected} active={tab === 'play' && !settings && !selectedCard && !abuseOpen && !ownFeedbackPending && !rentOpen && !courtHearingOpen} onAction={connection.act} onOpenChange={setJailQuizOpen} />}
    {selectedCard && <CardDetails card={selectedCard} onClose={() => setSelectedCard(null)} />}
    {connection.closed && <Dialog title="Pertandingan tidak valid." className="match-closed-dialog" onClose={connection.clearClosed}>
      <div className="match-closed-symbol"><SealWarning size={48} weight="duotone" /></div>
      <span className="invalid-stamp">DIBATALKAN · {connection.closed.code}</span>
      <p>{connection.closed.reason === 'admin_closed' ? 'Admin menutup room ini.' : connection.closed.reason === 'host_timeout' ? 'Pemilik room tidak tersambung kembali dalam 90 detik.' : connection.closed.reason === 'expired' ? 'Masa aktif room ini sudah berakhir.' : connection.closed.reason === 'host_left' ? 'Pemilik room telah keluar dari meja.' : 'Pemilik room mengakhiri pertandingan ini.'} Pertandingan dihentikan tanpa pemenang. Semua pemain bisa berkumpul lagi di room baru.</p>
      <Button className="full-width" onClick={() => { connection.clearClosed(); changeTab('play'); }}>Kembali ke meja <ArrowRight size={18} /></Button>
    </Dialog>}
    {settings && <Dialog title="Pengaturan" className="preferences-dialog" onClose={() => setSettings(false)}>
      <p className="settings-intro">Atur tampilan dan suara untuk perangkatmu.</p>
      <AppearanceSettings />
      <section className="sound-settings" aria-labelledby="sound-title"><h3 className="settings-section-title" id="sound-title">Suara</h3>
        <label className="settings-row"><span><SpeakerHigh size={21} /><span><strong>Suara permainan</strong><small>Dadu, kartu, transaksi, dan giliran.</small></span></span><input type="checkbox" checked={!muted} onChange={event => setMuted(!event.target.checked)} /></label>
        <div className="volume-control"><label htmlFor="game-volume">Volume <output htmlFor="game-volume">{Math.round(volume * 100)}%</output></label><input id="game-volume" aria-label="Volume suara" type="range" min="0" max="100" step="5" value={Math.round(volume * 100)} disabled={muted} onChange={event => setVolume(Number(event.target.value) / 100)} /></div>
        <Button tone="secondary" className="sound-preview" disabled={muted || volume === 0} onClick={playSoundPreview}><SpeakerHigh size={17} />Coba suara</Button>
      </section>
      <label className="settings-row"><span><GameIcon name="dice" size={21} /><span><strong>Kurangi animasi</strong><small>Tampilkan perubahan tanpa gerakan tambahan.</small></span></span><input type="checkbox" checked={reduceMotion} onChange={event => setReduceMotion(event.target.checked)} /></label>
      <Button tone="secondary" className="full-width" onClick={() => setSettings(false)}>Simpan kenyamanan <Check size={17} /></Button>
    </Dialog>}
  </div></CardCatalogProvider></SocialProvider>;
}
