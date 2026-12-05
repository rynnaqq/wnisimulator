import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { ArrowsOutSimple, ArrowsInSimple, ArrowRight, ArrowUUpLeft, ArrowClockwise, ArrowCounterClockwise, Bank, House, Planet, Sparkle, MapPin, FlagCheckered, Minus, Plus } from '@phosphor-icons/react';
import { getMatchTiles, movementDirection } from '../../../packages/game/src/index';
import type { Card, GameView, Tile } from '../../../packages/game/src/types';
import { Avatar, Button, CHARACTERS, Dialog, Dice, GameIcon, compact, money } from './ui';
import BoardPawn from './BoardPawn';
import { useCardCatalog } from './CardCatalog';
import { BOARD_GEOMETRY, boardGridPosition, boardPoint, pawnPath } from './board-motion';
import './board-motion.css';
import './board-refinement.css';

export default function Board({ game, myPlayerId, roomCode, onCard, reduceMotion = false, rolling = false, spectating = false }: { game: GameView | null; myPlayerId?: string; roomCode?: string; onCard?: (card: Card) => void; reduceMotion?: boolean; rolling?: boolean; spectating?: boolean }) {
  const { cards: CARDS } = useCardCatalog();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const TILES = useMemo(() => getMatchTiles(game), [game?.propertyEconomy, game?.propertyCities]);
  const selected = TILES.find(tile => tile.id === selectedId) ?? null;
  const [viewMode, setViewMode] = useState<'auto' | 'overview' | 'detail'>('auto');
  const [compactScreen, setCompactScreen] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 850px)').matches);
  const [boardScale, setBoardScale] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('wni-board-scale'));
      return Number.isInteger(saved) && saved >= 80 && saved <= 120 && saved % 10 === 0 ? saved : 100;
    } catch { return 100; }
  });
  const fit = viewMode !== 'detail';
  const [following, setFollowing] = useState(true);
  const [focusRequest, setFocusRequest] = useState(0);
  const viewport = useRef<HTMLDivElement>(null);
  const followingRef = useRef(true);
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const lastCard = game?.lastCard ? CARDS.find(c => c.id === game.lastCard?.cardId) : null;
  const current = game?.players[game.turnIndex];
  const properties = game?.properties || {};
  const preview = !game;
  const currentTile = current && current.bekasiReturn === null ? TILES[current.position] : null;
  const currentProperty = currentTile ? properties[currentTile.id] : null;
  const currentOwner = game?.players.find(p => p.id === currentProperty?.ownerId);
  const bekasiPlayers = game?.players.filter(p => p.bekasiReturn !== null && p.status === 'active') || [];
  const previous = useRef<{ game: GameView | null; code?: string }>({ game, code: roomCode });
  const motionKey = `${roomCode}-${game?.version}`;
  const diceActor = game?.decision.kind === 'dice' ? game.players.find(player => player.id === game.decision.playerId) : null;
  const rollSteps = diceActor ? game!.dice.reduce((sum, value) => sum + value, 0) : 0;
  const direction = game && current ? movementDirection(game, current.id) : game?.direction ?? 1;
  const destination = diceActor && rollSteps ? (diceActor.position + direction * rollSteps + TILES.length) % TILES.length : null;
  const route = diceActor && destination !== null ? pawnPath(diceActor.position, destination, direction, rollSteps) : [];
  const routePoints = route.map(index => { const point = boardPoint(index); return `${point.x},${point.y}`; }).join(' ');
  const lastSpecialRoll = game?.events?.slice().reverse().find(event => event.kind === 'dice_rolled');
  const courtDie = game?.dice.length === 1 && lastSpecialRoll?.kind === 'dice_rolled' && lastSpecialRoll.context === 'court' && lastSpecialRoll.turn === game.turn && lastSpecialRoll.values[0] === game.dice[0];
  const storedDiceLabel = game?.dice.length ? courtDie ? 'PUTUSAN PENGADILAN' : game.dice.length === 1 ? 'HASIL DADU' : `TOTAL ${game.dice.reduce((a, b) => a + b, 0)} LANGKAH` : 'DUA DADU, SATU NASIB';
  const storedDiceDescription = game?.dice.length ? courtDie ? 'Angka vonis, bukan jumlah langkah.' : game.dice.length === 1 ? 'Hasil lemparan sudah diterapkan.' : 'Perjalanan warga berlanjut.' : 'Siap mengundi nasib.';
  const paths = useMemo(() => {
    const before = previous.current;
    const plans = new Map<string, number[]>();
    if (game && before.game && before.code === roomCode && game.version > before.game.version && game.turn >= before.game.turn) {
      for (const player of game.players) {
        const old = before.game.players.find(p => p.id === player.id);
        if (!old) continue;
        const knownRoll = before.game.decision.kind === 'dice' && before.game.decision.playerId === player.id && (game.turn === before.game.turn || game.version === before.game.version + 1);
        // Polls can skip the confirmation snapshot. The same actor/turn plus an
        // exact matching destination still gives a reliable perimeter route.
        const sameTurnRoll = before.game.turn === game.turn && before.game.decision.kind === 'roll' && before.game.decision.playerId === player.id && game.players[game.turnIndex]?.id === player.id;
        const steps = knownRoll ? before.game.dice.reduce((a, b) => a + b, 0) : sameTurnRoll ? game.dice.reduce((a, b) => a + b, 0) : undefined;
        const walkToPertamina = TILES[player.position]?.kind === 'pertamina' && game.lastCard?.playerId === player.id && (game.lastCard?.cardId === 'baru-kehabisan-bensin' || game.lastCard?.cardId === 'baru-spbu-angkut-bensin');
        if (game.version > before.game.version + 1 && !knownRoll && !sameTurnRoll && !walkToPertamina) continue;
        plans.set(player.id, pawnPath(old.position, player.position, movementDirection(before.game, player.id), steps, walkToPertamina));
      }
    }
    return plans;
  }, [motionKey]);
  useEffect(() => { previous.current = { game, code: roomCode }; }, [game, roomCode]);
  const pawns = game?.players.filter(p => p.status === 'active' && p.bekasiReturn === null && p.position >= 0) || [];
  useEffect(() => {
    const query = window.matchMedia('(max-width: 850px)');
    const update = () => setCompactScreen(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  useEffect(() => { setViewMode('auto'); }, [roomCode, !!game]);
  useEffect(() => {
    if (!game || compactScreen) return;
    try { localStorage.setItem('wni-board-scale', String(boardScale)); } catch { /* Sizing also works when preferences cannot be stored. */ }
  }, [boardScale, compactScreen, !!game]);
  useLayoutEffect(() => {
    const layout = viewport.current?.closest<HTMLElement>('.play-layout');
    if (!layout || compactScreen) return;
    layout.style.setProperty('--board-user-scale', String(boardScale / 100));
    return () => { layout.style.removeProperty('--board-user-scale'); };
  }, [boardScale, compactScreen, !!game]);
  useLayoutEffect(() => {
    const scroller = viewport.current;
    if (!scroller || !compactScreen || fit || !game) return;
    const dock = document.querySelector<HTMLElement>('.mobile-controls');
    const sizeToControls = () => {
      const pageTop = scroller.getBoundingClientRect().top + window.scrollY;
      const controlsHeight = dock?.getBoundingClientRect().height ?? 145;
      const height = Math.max(240, Math.min(560, window.innerHeight - pageTop - controlsHeight - 14));
      scroller.style.setProperty('--board-play-viewport-height', `${height}px`);
    };
    sizeToControls();
    const observer = new ResizeObserver(sizeToControls);
    if (scroller.parentElement) observer.observe(scroller.parentElement);
    if (dock) observer.observe(dock);
    window.addEventListener('resize', sizeToControls);
    return () => { observer.disconnect(); window.removeEventListener('resize', sizeToControls); scroller.style.removeProperty('--board-play-viewport-height'); };
  }, [compactScreen, fit, roomCode, !!game, !!lastCard]);
  useLayoutEffect(() => {
    const scroller = viewport.current;
    if (!scroller) return;
    followingRef.current = true;
    setFollowing(true);
    if (fit) {
      scroller.scrollTo({ left: 0, top: 0, behavior: 'instant' });
      return;
    }
    const target = currentTile
      ? scroller.querySelector<HTMLElement>(`[data-tile-id="${currentTile.id}"]`)
      : current?.bekasiReturn !== null ? scroller.querySelector<HTMLElement>('.bekasi-island') : null;
    if (!target) return;
    const followPawn = (smooth = false) => {
      if (!followingRef.current) return;
      const frame = scroller.getBoundingClientRect();
      const tile = target.getBoundingClientRect();
      // Pan this viewport only. Following a turn must never move the page.
      scroller.scrollTo({
        left: scroller.scrollLeft + tile.left - frame.left - (scroller.clientWidth - tile.width) / 2,
        top: scroller.scrollTop + tile.top - frame.top - (scroller.clientHeight - tile.height) / 2,
        behavior: smooth && !reduceMotion ? 'smooth' : 'instant',
      });
    };
    followPawn(focusRequest > 0);
    const resize = new ResizeObserver(() => followPawn());
    resize.observe(scroller);
    return () => resize.disconnect();
  }, [fit, current?.id, current?.position, current?.bekasiReturn, focusRequest, roomCode, reduceMotion]);
  const focusPawn = () => { setViewMode('detail'); setFocusRequest(request => request + 1); };
  const pauseFollow = () => { followingRef.current = false; setFollowing(false); };
  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    suppressClick.current = false;
    if (fit || event.pointerType !== 'mouse' || event.button !== 0) return;
    drag.current = { x: event.clientX, y: event.clientY, left: event.currentTarget.scrollLeft, top: event.currentTarget.scrollTop, moved: false };
  };
  const moveDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = drag.current;
    if (!gesture) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.moved && Math.hypot(dx, dy) < 6) return;
    if (!gesture.moved) {
      gesture.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      event.currentTarget.dataset.dragging = 'true';
      pauseFollow();
    }
    suppressClick.current = true;
    event.preventDefault();
    event.currentTarget.scrollLeft = gesture.left - dx;
    event.currentTarget.scrollTop = gesture.top - dy;
  };
  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    drag.current = null;
    delete event.currentTarget.dataset.dragging;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const locationName = currentTile?.name || 'Planet Bekasi';
  const locationDetail = currentProperty?.toll ? 'Jalan tol Negara' : currentOwner ? `Milik ${currentOwner.name}` : currentProperty?.ownerId === 'state' ? 'Milik Negara' : currentTile?.price ? `Sertifikat ${compact(currentTile.price)}` : currentTile?.kind === 'pertamina' ? 'Bensin Rp16 rb/liter' : currentTile?.group || (currentTile ? 'Petak khusus' : 'Pengasingan sementara');
  const currentLocation = <>{currentTile ? <button type="button" className={`board-current-location ${!fit ? 'board-location-pinned' : ''}`} data-testid="board-current-location" onClick={() => setSelectedId(currentTile.id)} aria-label={`Lihat detail posisi ${current?.name}: ${locationName}, ${locationDetail}`}><MapPin size={23} weight="duotone" /><span><small>{!fit ? `POSISI ${current?.name}` : 'POSISI SEKARANG'}</small><strong>{locationName}</strong><span>{locationDetail}</span></span><ArrowRight size={16} /></button> : <div className={`board-current-location ${!fit ? 'board-location-pinned' : ''}`} data-testid="board-current-location"><Planet size={23} weight="duotone" /><span><small>{!fit ? `POSISI ${current?.name}` : 'POSISI SEKARANG'}</small><strong>{locationName}</strong><span>{locationDetail}</span></span></div>}</>;

  return <section className={`board-section ${game ? 'board-section-playing' : ''}`} aria-label="Papan permainan WNI Simulator">
    <div className="board-topline"><span className="board-caption"><span className={`status-dot ${preview ? 'status-muted' : ''}`} /><span>{preview ? 'MEJA PRATINJAU' : spectating ? 'MEJA TEMAN' : `RUANG ${roomCode}`}<small>{preview ? 'Ketuk petak untuk menjelajah' : `Ronde ${game.round} · Giliran ${game.turn}`}</small></span></span><div className="board-view-controls" role="group" aria-label="Tampilan papan">
      {game?.status === 'playing' && !compactScreen && fit && <div className="board-size-control" role="group" aria-label="Ukuran papan">
        <button type="button" aria-label="Perkecil ukuran papan" disabled={boardScale <= 80} onClick={() => setBoardScale(scale => Math.max(80, scale - 10))}><Minus size={16} weight="bold" /></button>
        <output data-testid="board-scale" aria-live="polite" aria-label="Skala papan">{boardScale}%</output>
        <button type="button" aria-label="Perbesar ukuran papan" disabled={boardScale >= 120} onClick={() => setBoardScale(scale => Math.min(120, scale + 10))}><Plus size={16} weight="bold" /></button>
      </div>}
      <button type="button" className="text-button board-fit" data-testid="board-zoom-control" onClick={() => setViewMode(fit ? 'detail' : 'overview')} aria-label={fit ? 'Perbesar papan' : 'Lihat ringkasan seluruh papan'} aria-pressed={!fit}>{fit ? <ArrowsOutSimple size={17} /> : <ArrowsInSimple size={17} />}<span>{fit ? 'Perbesar' : 'Ringkasan'}</span></button>{game && <button type="button" className="text-button board-focus-control" data-testid="board-focus-control" onClick={focusPawn} aria-label="Fokus ke pion aktif" aria-pressed={!fit && following} title="Perbesar dan ikuti pion yang sedang bermain"><MapPin size={17} weight={!fit && following ? 'fill' : 'regular'} /><span>Ikuti pion</span></button>}</div></div>
    {game && !fit && <div className={`board-detail-header ${lastCard ? 'board-detail-header-with-card' : ''}`}>{currentLocation}{lastCard && <button type="button" className={`last-card board-last-card-pinned ${lastCard.deck}`} onClick={() => onCard?.(lastCard)} aria-label={`Lihat kartu terakhir: ${lastCard.title}`}><GameIcon name={lastCard.deck} size={20} weight="fill" /><span><small>KARTU TERAKHIR</small><strong>{lastCard.title}</strong></span><ArrowRight size={14} /></button>}</div>}
    <div ref={viewport} className={`board-scroll ${fit ? 'board-fit-view' : 'board-full-view'}`} data-testid="board-viewport" data-board-mode={fit ? 'overview' : 'detail'} data-following={!fit && following || undefined} tabIndex={!fit ? 0 : undefined} role={!fit ? 'region' : undefined} aria-label={!fit ? game ? 'Papan diperbesar. Geser untuk menjelajah; pion aktif diikuti saat giliran berubah.' : 'Papan pratinjau diperbesar. Geser untuk menjelajah.' : undefined} aria-describedby={game && !fit ? 'board-pan-instructions' : undefined} onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onPointerLeave={event => { if (!event.currentTarget.hasPointerCapture(event.pointerId)) endDrag(event); }} onTouchMove={() => { if (!fit) pauseFollow(); }} onWheel={() => { if (!fit) pauseFollow(); }} onKeyDown={event => { if (!fit && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End'].includes(event.key)) pauseFollow(); }} onClickCapture={event => { if (suppressClick.current) { event.preventDefault(); event.stopPropagation(); suppressClick.current = false; } }}>
      <div className={`board ${game?.stopActive ? 'stop-active' : ''} ${game ? 'board-playing' : ''} ${direction === -1 ? 'board-reversed' : ''} ${diceActor ? 'board-route-active' : ''}`} style={{ '--board-edge-track': `${BOARD_GEOMETRY.edgeTrack}fr`, '--board-inner-track': `${BOARD_GEOMETRY.innerTrack}fr` } as CSSProperties}>
        {TILES.map((tile, index) => {
          const { row, col } = boardGridPosition(index);
          const property = properties[tile.id];
          const owner = game?.players.find(p => p.id === property?.ownerId);
          const residents = game?.players.filter(p => p.status === 'active' && p.bekasiReturn === null && p.position === index) || [];
          const isCorner = index % 10 === 0;
          const tileEdge = isCorner ? 'corner' : index < 10 || (index > 20 && index < 30) ? 'horizontal' : 'vertical';
          const isCurrent = residents.some(p => p.id === current?.id);
          const routeStep = route.indexOf(index);
          return <button key={tile.id} data-tile-id={tile.id} data-edge={tileEdge} data-route-step={routeStep > 0 ? routeStep : undefined} className={`board-tile tile-${tile.kind} ${isCorner ? 'tile-corner' : ''} ${isCurrent ? 'tile-current' : ''} ${residents.length ? 'tile-occupied' : ''} ${owner ? 'tile-owned' : ''} ${property?.ownerId === 'state' ? 'tile-state' : ''} ${routeStep > 0 ? 'tile-on-route' : ''} ${destination === index ? 'tile-destination' : ''}`} style={{ gridRow: row, gridColumn: col, '--group-color': tile.color, '--owner-color': owner ? CHARACTERS[owner.character].color : undefined, '--route-step': routeStep } as CSSProperties} onClick={() => setSelectedId(tile.id)} aria-label={`${tile.name}${tile.price ? `, harga ${money(tile.price)}` : ''}${owner ? `, milik ${owner.name}` : property?.ownerId === 'state' ? ', milik Negara' : ''}${residents.length ? `, pion ${residents.map(p => p.name).join(', ')}` : ''}${destination === index ? ', tujuan lemparan dadu' : ''}`}>
            <span className="tile-number" aria-hidden="true">{String(index).padStart(2, '0')}</span>
            {tile.kind === 'property' && <span className="property-band" />}
            {tile.kind !== 'property' && <GameIcon className="tile-icon" name={property?.toll ? 'toll' : tile.kind} size={index % 10 === 0 ? 30 : 26} weight={tile.kind === 'takdir' || tile.kind === 'musibah' ? 'fill' : 'duotone'} />}
            {property?.toll ? <><GameIcon className="tile-icon" name="toll" size={24} weight="duotone" /><span className="tile-name">TOL NEGARA</span></> : <span className="tile-name">{tile.name}</span>}
            {tile.price && !property?.toll && <span className="tile-price">{compact(tile.price)}</span>}
            {tile.kind === 'start' && <span className="tile-price">+1 jt <ArrowUUpLeft size={11} /></span>}
            {tile.kind === 'pertamina' && <span className="tile-price">16 rb/L</span>}
            {property?.level ? <span className={`tile-houses houses-${property.level}`}><House size={11} weight="fill" />{property.level === 2 ? 'OKB' : ''}</span> : null}
            {owner && <span className="owner-dot" title={`Milik ${owner.name}`} />}
            {property?.ownerId === 'state' && <Bank className="owner-state" size={11} aria-label="Milik Negara" />}
            {destination === index && <span className="tile-destination-flag" aria-hidden="true"><FlagCheckered size={10} weight="fill" /></span>}
          </button>;
        })}
        <div className="board-center">
          {game ? <>
            <div className="board-live-heading"><span className="little-flag"><i /><i /></span><strong>WNI <span>SIMULATOR</span></strong>{game.stopActive && <b className="board-stop-tag" title="Fase sulit dimulai">STOP</b>}<span className={`board-live-direction ${direction === -1 ? 'board-tip-reverse' : ''}`} title={direction === -1 ? 'Arus balik' : 'Searah jarum jam'}>{direction === -1 ? <ArrowCounterClockwise size={16} /> : <ArrowClockwise size={16} />}</span></div>
            <div className="center-live">
              <div className="board-current-turn" aria-live="polite" aria-atomic="true">{current && <Avatar character={current.character} size="small" />}<span><small>{game.status === 'finished' ? 'PERMAINAN BERAKHIR' : current?.id === myPlayerId ? 'INI GILIRANMU' : 'GILIRAN WARGA'}</small><strong>{current?.name}</strong></span><span className="board-turn-number">#{game.turn}</span></div>
              {fit && currentLocation}
              <div className="center-dice" data-rolling={rolling || undefined} key={`${game.turn}-${game.dice.join('-')}`}><div className="dice-pair">{(game.dice.length ? game.dice : [0, 0]).map((d, i) => <Dice value={d} index={i} key={i} />)}</div><div><span>{rolling ? 'MENGUNDI NASIB…' : diceActor && destination !== null ? `${rollSteps} LANGKAH ${direction === -1 ? 'MUNDUR' : 'MAJU'}` : storedDiceLabel}</span><p>{diceActor && destination !== null ? <><FlagCheckered size={13} />{TILES[destination].name}</> : storedDiceDescription}</p></div></div>
            </div>
            <div className={`city-art ${lastCard && fit ? 'city-art-with-card' : ''}`}><img src="/art/kampung-cutout.webp" alt="Kampung Indonesia dengan warung, angkot, tetangga, dan kurir motor" width="1000" height="667" fetchPriority="high" />{lastCard && fit ? <button key={`${lastCard.id}-${game.lastCard?.playerId}-${game.turn}`} className={`last-card ${lastCard.deck}`} onClick={() => onCard?.(lastCard)} aria-label={`Lihat kartu terakhir: ${lastCard.title}`}><GameIcon name={lastCard.deck} size={22} weight="fill" /><span><small>KARTU TERBUKA</small><strong>{lastCard.title}</strong></span><ArrowRight size={16} /></button> : <span className="state-stamp">NEGARA<br />SELALU<br /><b>JUARA 1</b></span>}</div>
          </> : <>
          <div className="center-top"><span className="little-flag"><i /><i /></span><span>SIMULASI HIDUP WARGA +62</span><Sparkle size={16} weight="duotone" /></div>
          <div className="board-wordmark"><span>WNI</span><strong>SIMULATOR</strong></div>
          <p className="board-motto">Jadi warga. Coba bertahan.</p>
          <div className="city-art"><img src="/art/kampung-cutout.webp" alt="Ilustrasi kampung Indonesia dengan warung, angkot, tetangga, dan kurir motor" width="1000" height="667" fetchPriority="high" /><span className="state-stamp">NEGARA<br />SELALU<br /><b>JUARA 1</b></span></div>
          <div className="preview-dice"><div className="dice-pair"><Dice value={5} /><Dice value={2} index={1} /></div><p>Rezeki boleh acak.<br /><strong>Teman main jangan.</strong></p></div>
          </>}
          <div className="board-center-footer"><span><Bank size={15} weight="duotone" />{game ? `Kas Negara ${money(game.stateCash)}` : 'Negara selalu punya rencana.'}</span><span>EDISI WARGA</span></div>
          {(!game || bekasiPlayers.length > 0) && <div className="bekasi-island" title="Planet Bekasi: tempat pengasingan sementara"><Planet size={30} /><span>PLANET<br /><b>BEKASI</b></span>{bekasiPlayers.map(p => <Avatar key={p.id} character={p.character} size="small" />)}</div>}
        </div>
        {route.length > 1 && <svg className="board-route-overlay" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" key={`${game?.turn}-${game?.dice.join('-')}-${diceActor?.id}`}><polyline points={routePoints} pathLength="100" /><circle cx={boardPoint(destination!).x} cy={boardPoint(destination!).y} r="2.3" /></svg>}
        {pawns.length > 0 && <div className="board-pawn-layer">{pawns.map(p => {
          const group = pawns.filter(other => other.position === p.position);
          return <BoardPawn key={p.id} id={p.id} name={p.name} character={p.character} position={p.position} slot={group.findIndex(other => other.id === p.id)} count={group.length} active={p.id === current?.id} mine={p.id === myPlayerId} path={paths.get(p.id) || []} motionKey={motionKey} reduceMotion={reduceMotion} />;
        })}</div>}
      </div>
    </div>
    {game && !fit && <div className="board-focus-readout" id="board-pan-instructions"><MapPin size={15} weight={following ? 'fill' : 'regular'} /><span>{following ? <>Mengikuti <strong>{current?.name}</strong></> : <>Sedang menjelajah · tekan <strong>Ikuti pion</strong></>}</span><small>Geser ↔ ↕</small></div>}
    <div className="board-bottomline"><div className="island-legend">{[['Sumatera', '#e8a848'], ['Kalimantan', '#55a878'], ['Sulawesi', '#4d9bc4'], ['Jawa', '#d96767'], ['Maluku', '#438788'], ['Papua', '#526f9f'], ['Bali & Nusa', '#a77ac4']].map(([n, c]) => <span key={n}><i style={{ background: c }} />{n}</span>)}</div><span className={`board-tip ${direction === -1 ? 'board-tip-reverse' : ''}`}>{game ? direction === -1 ? <><ArrowCounterClockwise size={13} />Arus balik</> : <><ArrowClockwise size={13} />Searah jarum jam</> : 'Klik petak untuk detail'}</span></div>
    {diceActor && destination !== null && <div className="board-route-note" aria-live="polite"><MapPin size={16} weight="duotone" /><span><strong>{diceActor.id === myPlayerId ? 'Tujuanmu' : `Tujuan ${diceActor.name}`}: {TILES[destination].name}</strong><small>{rollSteps} langkah {direction === -1 ? 'mundur' : 'maju'} · konfirmasi dadu untuk bergerak</small></span><FlagCheckered size={19} weight="duotone" /></div>}
    {game?.propertyEconomy && <p className="board-market-note" data-testid="board-market-note">{game.propertyCities ? '25 kota dipilih acak dari seluruh Indonesia. Harga tanah mengikuti UMK/UMP kota; lihat sumbernya pada detail petak.' : 'Harga kota diacak saat pertandingan dimulai. Sewa dan biaya bangunan mengikuti harga pertandingan ini.'}</p>}
    {selected && <Dialog title={selected.name} onClose={() => setSelectedId(null)} className="property-dialog">
      <div className="property-detail-banner" style={{ '--group-color': selected.color } as CSSProperties}><GameIcon name={properties[selected.id]?.toll ? 'toll' : selected.kind} size={44} /><span>{properties[selected.id]?.toll ? 'JALAN TOL NEGARA' : selected.group || 'PETAK KHUSUS'}</span></div>
      <p>{selected.description}</p>
      {selected.city && <aside className="property-wage" data-testid="property-wage"><div><span>{selected.city.wageType} {selected.city.year} · {selected.city.provinceName}</span><strong>{money(selected.city.wage)}<small> / bulan</small></strong></div>{selected.city.referenceNote && <p>{selected.city.referenceNote}</p>}<p>Harga tanah permainan = 75% acuan upah, dibulatkan ke Rp50.000. Ini nilai permainan.</p><a href={selected.city.sourceUrl} target="_blank" rel="noopener noreferrer">Sumber upah <ArrowRight size={15} aria-hidden="true" /></a></aside>}
      {game && <div className="property-residents"><MapPin size={17} weight="duotone" /><span>Petak {String(TILES.indexOf(selected)).padStart(2, '0')}<strong>{pawns.filter(p => TILES[p.position]?.id === selected.id).map(p => p.name).join(', ') || 'Belum ada pion di sini'}</strong></span></div>}
      {selected.kind === 'pertamina' && <><div className="property-value"><span>Harga bensin</span><strong>Rp16.000 / liter</strong></div><p className="fine-print">Jumlah liter dihitung dari total mata dadu saat pion melangkah ke Pertamina.</p></>}
      {selected.price && <><div className="property-value"><span>Harga sertifikat</span><strong>{money(selected.price)}</strong></div><div className="rent-table"><div><span>Tanah kosong</span><b>{money(selected.rents![0])}</b></div><div><span>Rumah Subsidi</span><b>{money(selected.rents![1])}</b></div><div><span>Rumah OKB</span><b>{money(selected.rents![2])}</b></div></div><p className="fine-print">Bangun Subsidi {money(selected.buildCost!)} · Upgrade OKB {money(selected.upgradeCost!)}. Pembangunan tersedia saat melewati Gajian.</p><p className="property-owner">Pemilik: <strong>{properties[selected.id]?.ownerId === 'state' ? 'Negara — tidak dijual kembali' : game?.players.find(p => p.id === properties[selected.id]?.ownerId)?.name || 'Belum dimiliki'}</strong></p></>}
      <Button tone="secondary" onClick={() => setSelectedId(null)} className="full-width">Kembali ke papan</Button>
    </Dialog>}
  </section>;
}
