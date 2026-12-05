import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Check, Copy, Crown, DoorOpen, HandCoins, House, Link, LockKey, Play, Plus, ShieldCheck, SpinnerGap, User, UsersThree, WifiSlash, Robot, Trash } from '@phosphor-icons/react';
import type { Card, GameAction } from '../../../packages/game/src/types';
import { getMatchTiles } from '../../../packages/game/src/index';
import { accountUsername } from '../../../packages/accounts/src/identity';
import { useRoomConnection } from './connection';
import { useAuth } from './Auth';
import { Avatar, Button, CHARACTERS, Dialog, GameIcon, money } from './ui';
import { backendConfig } from './backend-config';
import GameActions from './GameActions';
import { useCardCatalog } from './CardCatalog';
import { AdminBadge } from './AdminBadge';
import './computers.css';
import { RoomChat } from './Social';

type Connection = ReturnType<typeof useRoomConnection>;
const ignore = (promise: Promise<unknown>) => { void promise.catch(() => {}); };

export default function RoomPanel({ connection, onCard, onRules, notify }: { connection: Connection; onCard: (card: Card) => void; onRules: () => void; notify: (text: string) => void }) {
  const { room, busy, connected, resuming, request, act, leave } = connection;
  const { session, isAdmin, showAdminBadge } = useAuth();
  const { cards: CARDS } = useCardCatalog();
  const initialCode = new URLSearchParams(window.location.search).get('room') || '';
  const [mode, setMode] = useState<'create' | 'join'>(initialCode ? 'join' : 'create');
  const [name, setName] = useState(() => backendConfig.mode === 'socket' ? localStorage.getItem('wni-nickname') || '' : '');
  const cloudName = accountUsername(session?.user);
  const playerName = backendConfig.mode === 'supabase' ? cloudName ?? '' : name.trim();
  const [code, setCode] = useState(initialCode.toUpperCase());
  const [character, setCharacter] = useState(0);
  const [firstPlayerId, setFirstPlayerId] = useState('');
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const [showAssets, setShowAssets] = useState(false);
  useEffect(() => { if (room && !room.players.some(p => p.id === firstPlayerId)) setFirstPlayerId(room.hostId); }, [room?.players.length, room?.hostId, firstPlayerId]);
  useEffect(() => { if (!room) { setConfirmLeave(false); setConfirmAbandon(false); setShowAssets(false); } }, [room?.code]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (backendConfig.mode === 'socket') localStorage.setItem('wni-nickname', playerName);
    ignore(request(mode === 'create' ? 'room:create' : 'room:join', mode === 'create' ? { name: playerName, character } : { name: playerName, code: code.trim().toUpperCase(), character }));
  };
  const copyInvite = async () => {
    if (!room) return;
    const url = new URL(window.location.href); url.search = ''; url.searchParams.set('room', room.code);
    try { await navigator.clipboard.writeText(url.toString()); notify('Tautan undangan disalin. Ajak warga lainnya!'); }
    catch { notify(`Bagikan kode ruang: ${room.code}`); }
  };

  if (!room && connection.recoveryPending) return <aside className="room-panel welcome-panel recovery-panel"><GameIcon name="shield" size={38} /><h2>{backendConfig.mode === 'supabase' ? 'Sambungkan ke mejamu.' : 'Kursimu masih tersimpan.'}</h2><p>{backendConfig.mode === 'supabase' ? resuming ? 'Sedang memeriksa ruang aktif dan tindakan terakhir akunmu.' : 'Layanan permainan belum merespons. Coba sambungkan lagi untuk memeriksa kursimu.' : resuming ? 'Sedang mengembalikan ruang dan keputusan terakhirmu.' : 'Server belum bisa memulihkan permainan. Identitas kursimu tetap aman di perangkat ini.'}</p><Button className="full-width" disabled={resuming || busy} onClick={connection.reconnect}>{resuming ? <><SpinnerGap size={19} className="spin" />Memulihkan kursi…</> : <>Coba pulihkan kursi <ArrowRight size={18} /></>}</Button><button className="rules-link" onClick={onRules}>Baca panduan sambil menunggu</button></aside>;

  if (!room) return <aside className="room-panel welcome-panel">
    <div className="welcome-title"><span className="little-flag"><i /><i /></span><h2>Kumpulkan warga.<br />Mulai dramanya.</h2><p>Bangun aset, hadapi takdir, dan bertahan dari Negara yang selalu juara satu.</p></div>
    <div className="entry-tabs" aria-label="Pilihan ruang"><button className={mode === 'create' ? 'selected' : ''} onClick={() => setMode('create')}><Plus size={17} />Buat ruang</button><button className={mode === 'join' ? 'selected' : ''} onClick={() => setMode('join')}><Link size={17} />Gabung ruang</button></div>
    <form onSubmit={submit} className="room-form">
      {backendConfig.mode === 'supabase'
        ? <p className="account-identity" data-testid="account-name"><User size={20} /><span>Bermain sebagai {cloudName ?? 'Akun warga'}</span>{isAdmin && showAdminBadge && <AdminBadge compact />}</p>
        : <><label htmlFor="nickname">Nama panggilan</label><input id="nickname" data-testid="nickname" autoComplete="nickname" placeholder="Mau dipanggil siapa?" minLength={1} maxLength={20} required value={name} onChange={e => setName(e.target.value)} /></>}
      {mode === 'join' && <><label htmlFor="room-code">Kode ruang</label><input id="room-code" data-testid="join-code" className="code-input" autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="ABC123" minLength={6} maxLength={6} required value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} /></>}
      <fieldset className="character-field"><legend>Pilih warga versimu</legend><div className="character-picker">{CHARACTERS.map((c, i) => <button type="button" key={c.name} className={character === i ? 'character-selected' : ''} aria-label={c.name} aria-pressed={character === i} onClick={() => setCharacter(i)}><Avatar character={i} size="large" />{character === i && <Check size={12} weight="bold" className="character-check" />}</button>)}</div><span className="character-name">{CHARACTERS[character].name}</span></fieldset>
      <Button type="submit" className="full-width" disabled={busy || !connected || resuming || !playerName}>{busy || resuming ? <><SpinnerGap size={19} className="spin" />{resuming ? 'Mengembalikan kursimu…' : 'Menyiapkan meja…'}</> : <>{mode === 'create' ? 'Buat ruang privat' : 'Gabung permainan'}<ArrowRight size={19} /></>}</Button>
      {mode === 'create' && <Button tone="secondary" className="full-width solo-button" disabled={busy || !connected || resuming || !playerName} onClick={() => {
        if (backendConfig.mode === 'socket') localStorage.setItem('wni-nickname', playerName);
        ignore(request('room:create', { name: playerName, character, bots: 1 }));
      }}><Robot size={20} weight="duotone" />Main dengan 1 komputer</Button>}
      {!connected && <p className="connection-help"><WifiSlash size={15} />Menghubungkan server. Papan tetap bisa dijelajahi.</p>}
    </form>
    <div className="room-promise"><UsersThree size={20} /><p><strong>Sendiri atau bareng. Satu nasib.</strong><span>Isi 2–5 kursi dengan teman dan komputer.</span></p></div>
    <button className="rules-link" onClick={onRules}>Baru jadi warga? Baca cara main <ArrowRight size={15} /></button>
  </aside>;

  const me = room.players.find(p => p.id === room.myPlayerId)!;
  const host = room.hostId === room.myPlayerId;
  const game = room.game;
  const TILES = getMatchTiles(game);
  const myGame = game?.players.find(p => p.id === room.myPlayerId);
  const mine = game ? TILES.filter(t => game.properties[t.id]?.ownerId === room.myPlayerId) : [];
  const myDecision = game?.decision.playerId === room.myPlayerId;
  const decisionPlayer = room.players.find(p => p.id === game?.decision.playerId);
  const decisionConnected = decisionPlayer?.connected;
  const options = game?.decision.options || [];

  return <aside className="room-panel active-room-panel">
    <div className="room-invite"><div><span>RUANG PRIVAT</span><strong data-testid="room-code">{room.code}</strong></div><button className="icon-button" onClick={() => ignore(copyInvite())} aria-label="Salin tautan undangan" title="Salin undangan"><Copy size={21} /></button></div>
    {room.status === 'lobby' ? <>
      <div className="lobby-heading"><h2>Warga mulai kumpul.</h2><p>{room.players.length < 2 ? 'Butuh 2 kursi untuk mulai. Ajak teman atau tambahkan komputer.' : 'Pilih siap, lalu tuan rumah bisa mulai. Komputer otomatis siap.'}</p></div>
      <div className="player-list lobby-players">{room.players.map(p => <div className={`player-row ${p.isBot ? 'computer-row' : ''}`} key={p.id}>
        <Avatar character={p.character} /><div className="player-identity"><strong>{p.name}{p.isAdmin && <AdminBadge compact />}{p.isBot && <small className="computer-badge"><Robot size={11} />CPU</small>}{p.id === room.myPlayerId && <small>kamu</small>}{p.id === room.hostId && <Crown size={13} />}</strong><span>{p.isBot ? 'Komputer · siap otomatis' : !p.connected ? 'Koneksi terputus' : p.ready ? 'Siap stres bareng' : 'Sedang bersiap'}</span></div>
        {p.isBot && host ? <button className="icon-button remove-computer" disabled={busy || !connected} aria-label={`Hapus komputer ${p.name}`} onClick={() => ignore(request('room:remove-bot', { playerId: p.id }))}><Trash size={17} /></button> : <span className={`ready-indicator ${p.ready ? 'is-ready' : ''}`}>{p.ready ? <Check size={17} weight="bold" /> : <span />}</span>}
      </div>)}{Array.from({ length: Math.max(0, 5 - room.players.length) }, (_, i) => <div className="empty-seat" key={i}><span><Plus size={19} /></span><p>Masih ada kursi kosong</p></div>)}</div>
      {host && <div className="computer-controls"><Button tone="secondary" className="full-width" disabled={busy || !connected || room.players.length >= 5} onClick={() => ignore(request('room:add-bot', {}))}><Robot size={19} weight="duotone" />Tambah komputer <Plus size={16} /></Button><small>{room.players.length >= 5 ? 'Semua kursi sudah terisi.' : 'Komputer mengambil keputusan sendiri dengan aturan yang sama.'}</small></div>}
      <Button tone={me?.ready ? 'secondary' : 'primary'} className="full-width" disabled={busy || !connected} onClick={() => ignore(request('room:ready', { ready: !me?.ready }))}><Check size={18} />{me?.ready ? 'Batal siap' : 'Siap main'}</Button>
      {host && <div className="host-controls"><label htmlFor="first-player">Siapa paling punya privilege?</label><select id="first-player" value={firstPlayerId || room.hostId} onChange={e => setFirstPlayerId(e.target.value)}>{room.players.map(p => <option value={p.id} key={p.id}>{p.name} jalan pertama</option>)}</select><Button className="full-width" disabled={busy || !connected || room.players.length < 2 || !room.players.every(p => p.ready && p.connected)} onClick={() => ignore(request('room:start', { firstPlayerId: firstPlayerId || room.hostId }))}><Play size={18} weight="fill" />Mulai permainan</Button></div>}
      <button className="text-button invite-action" onClick={() => ignore(copyInvite())}><Link size={16} />Salin undangan untuk teman</button>
    </> : room.status === 'abandoned' ? <div className="abandoned-state"><GameIcon name="shield" size={40} /><h2>Pertandingan tidak valid.</h2><p>Pemilik room sudah mengakhiri meja. Pertandingan dihentikan tanpa pemenang.</p><Button className="full-width" onClick={() => ignore(leave())}>Kembali ke beranda</Button></div> : game && <>
      <div className="game-players-heading"><h3>Warga di meja</h3><span>{game.players.filter(p => p.status === 'active').length} bertahan</span></div>
      <div className="player-list game-players">{game.players.map(p => {
        const lobby = room.players.find(lp => lp.id === p.id);
        return <div className={`player-row ${game.players[game.turnIndex]?.id === p.id && p.status === 'active' ? 'player-turn' : ''} ${p.status === 'bankrupt' ? 'player-bankrupt' : ''}`} key={p.id}><Avatar character={p.character} active={game.decision.playerId === p.id && p.status === 'active'} /><div className="player-identity"><strong>{p.name}{lobby?.isAdmin && <AdminBadge compact />}{lobby?.isBot && <small className="computer-badge"><Robot size={11} />CPU</small>}{p.id === room.myPlayerId && <small>kamu</small>}</strong><span>{p.status === 'bankrupt' ? 'Sudah bebas dari penderitaan' : !lobby?.connected ? 'Menyambung ulang…' : p.jailed ? 'Di Lapas' : p.bekasiReturn !== null ? 'Di Planet Bekasi' : `${Object.values(game.properties).filter(a => a.ownerId === p.id).length} sertifikat · ${p.laps} putaran`}</span></div><b className="player-cash">{money(p.cash)}</b></div>;
      })}</div>
      {game.status === 'finished' ? <div className="results-panel"><Crown size={38} weight="fill" /><h2>Negara tetap juara 1.</h2><p><strong>{game.players.find(p => p.id === game.winnerId)?.name || 'Tidak ada warga'}</strong> berhasil bertahan paling lama.</p><ol className="results-rankings"><li><b>1</b><span>Negara</span><Crown size={15} weight="fill" /></li>{[game.winnerId, ...game.eliminated.slice().reverse()].filter((id): id is string => Boolean(id)).map((id, index) => { const p = game.players.find(p => p.id === id); return p ? <li key={id}><b>{index + 2}</b><Avatar character={p.character} size="small" /><span>{p.name}</span><small>{index === 0 ? 'penyintas' : 'sudah lega'}</small></li> : null; })}</ol><div className="results-state"><span>Saldo kas Negara</span><strong>{money(game.stateCash)}</strong></div>{host ? <Button className="full-width" disabled={busy || !connected} onClick={() => ignore(request('room:rematch'))}>Buka meja lagi <ArrowRight size={18} /></Button> : <p className="fine-print">Tunggu tuan rumah membuka meja lagi.</p>}</div> : <div className={`decision-panel ${myDecision ? 'your-decision' : ''}`} data-testid="turn-panel">
        <div className="turn-chip"><span className="status-dot" />{myDecision ? 'GILIRANMU' : `MENUNGGU ${decisionPlayer?.name.toUpperCase() || 'WARGA'}`}</div>
        <h3>{game.decision.title}</h3><p>{game.decision.description}</p>
        {!decisionConnected && <div className="pause-notice"><WifiSlash size={18} />{decisionPlayer?.id === room.hostId ? 'Menunggu pemilik room kembali. Setelah 90 detik, pemilik dianggap menyerah dan room diteruskan pemain lain.' : `Permainan menunggu ${decisionPlayer?.name} tersambung kembali. Kursinya tetap aman.`}</div>}
        {myDecision && connected && <GameActions options={options} disabled={busy} onAction={action => ignore(act(action))} />}
        {!myDecision && <div className="waiting-note">{decisionPlayer?.isBot ? <Robot size={20} weight="duotone" /> : <span className="waiting-dots"><i /><i /><i /></span>}<span>{decisionPlayer?.isBot ? 'Komputer sedang menentukan langkahnya.' : 'Kamu tetap bisa melihat kartu dan sertifikat.'}</span></div>}
      </div>}
      {myGame && <div className="your-wallet"><div><HandCoins size={19} /><span>Dompetmu</span><strong>{money(myGame.cash)}</strong></div><button className="text-button" onClick={() => setShowAssets(true)}><House size={16} />{mine.length} sertifikat <ArrowRight size={14} /></button></div>}
      {game.ownHand.length > 0 && <div className="stored-cards"><h4><ShieldCheck size={17} />Kartu simpananmu <span>{game.ownHand.length}</span></h4>{game.ownHand.map((id, i) => { const c = CARDS.find(c => c.id === id); return c ? <button key={`${id}-${i}`} onClick={() => onCard(c)}><GameIcon name={c.deck} size={17} /><span>{c.title}</span><ArrowRight size={14} /></button> : null; })}<p>Pakai lewat pilihan tindakan saat waktunya tepat.</p></div>}
    </>}
    <RoomChat />
    <p className="host-rule-note"><ShieldCheck size={15} /><span>Pemilik keluar, permainan tetap berlanjut. Room berpindah ke pemain lain.</span></p>
    <div className="room-bottom-actions"><button className="text-button" onClick={onRules}>Panduan</button>{host && room.status === 'playing' && <button className="text-button" onClick={() => setConfirmAbandon(true)}>Akhiri meja</button>}<button className="text-button leave-button" onClick={() => setConfirmLeave(true)}><DoorOpen size={15} />Keluar ruang</button></div>
    {confirmAbandon && <Dialog title="Akhiri meja untuk semua?" onClose={() => setConfirmAbandon(false)}><p>Permainan akan ditutup tanpa menentukan pemenang. Gunakan jika teman tidak bisa kembali atau kalian sepakat berhenti.</p><div className="dialog-actions"><Button tone="secondary" onClick={() => setConfirmAbandon(false)}>Lanjut bermain</Button><Button tone="danger" disabled={busy} onClick={() => ignore(request('room:abandon').then(() => setConfirmAbandon(false)))}>Ya, akhiri meja</Button></div></Dialog>}
    {confirmLeave && <Dialog title={game?.status === 'playing' ? 'Keluar dan menyerah?' : 'Tinggalkan meja?'} onClose={() => setConfirmLeave(false)}><p>{game?.status === 'playing' ? 'Keluar saat permainan berlangsung berarti menyerah. Asetmu akan menjadi milik Negara dan kamu tidak bisa kembali bermain di pertandingan ini. Pemain lain tetap melanjutkan sampai ada pemenang.' : 'Kamu bisa bergabung ke ruang lain setelah keluar.'}</p>{host && <p>Kepemilikan room berpindah otomatis ke pemain manusia yang masih ada. Jika semua pemain manusia keluar, room ditutup.</p>}<div className="dialog-actions"><Button tone="secondary" onClick={() => setConfirmLeave(false)}>Tetap di sini</Button><Button tone="danger" disabled={busy} onClick={() => { ignore(leave().then(() => setConfirmLeave(false))); }}>Ya, keluar</Button></div></Dialog>}
    {showAssets && <Dialog title="Sertifikat tanahmu" onClose={() => setShowAssets(false)}>{mine.length ? <div className="asset-list">{mine.map(t => <div key={t.id}><span className="asset-color" style={{ background: t.color }} /><div><strong>{t.name}</strong><span>{game?.properties[t.id].level === 2 ? 'Rumah OKB' : game?.properties[t.id].level === 1 ? 'Rumah Subsidi' : 'Tanah kosong'}</span></div><b>{money(t.price!)}</b></div>)}</div> : <p>Belum ada sertifikat. Beli tanah kosong saat pionmu berhenti di sana.</p>}<p className="fine-print">Nilai di atas adalah harga beli tanah. Penjualan ke Negara bernilai 50%. Gunakan pilihan likuidasi ketika ada tagihan yang belum dapat dibayar.</p></Dialog>}
  </aside>;
}
