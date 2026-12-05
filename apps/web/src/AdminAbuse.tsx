import { useEffect, useId, useState } from 'react';
import { CheckCircle, DiceFive, Eraser, FastForward, HandCoins, LockKeyOpen, Minus, Plus, Receipt, ShieldCheck, SlidersHorizontal, Sparkle, SpinnerGap, WarningCircle } from '@phosphor-icons/react';
import type { GameView } from '../../../packages/game/src/types';
import { MAX_ADMIN_CASH, type AdminAbuseAction, type AdminDiceContext } from '../../../packages/game/src/admin-abuse';
import { Avatar, Button, Dialog, money } from './ui';
import './admin-abuse.css';

const contextNames: Record<AdminDiceContext, string> = { movement: 'Gerak', card: 'Kartu', court: 'Pengadilan', jail: 'Lapas' };
const dieValues = [1, 2, 3, 4, 5, 6];

export default function AdminAbuse({ game, myPlayerId, canManage, busy, connected, open, onOpenChange, onAction }: {
  game: GameView;
  myPlayerId?: string;
  canManage: boolean;
  busy: boolean;
  connected: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAction: (action: AdminAbuseAction) => Promise<unknown>;
}) {
  const uid = useId();
  const state = game.adminAbuse;
  const eligible = canManage && game.status === 'playing' && game.players.some(player => player.id === myPlayerId && player.status === 'active');
  const activePlayers = game.players.filter(player => player.status === 'active');
  const [targetId, setTargetId] = useState(() => activePlayers.find(player => player.id !== myPlayerId)?.id ?? activePlayers[0]?.id ?? '');
  const [amount, setAmount] = useState('1000000');
  const [context, setContext] = useState<AdminDiceContext>('movement');
  const [dice, setDice] = useState([6, 6, 0]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const target = activePlayers.find(player => player.id === targetId);
  const activeIds = activePlayers.map(player => player.id).join(',');
  useEffect(() => {
    if (!activePlayers.some(player => player.id === targetId)) setTargetId(activePlayers.find(player => player.id !== myPlayerId)?.id ?? activePlayers[0]?.id ?? '');
  }, [activeIds, targetId, myPlayerId]);
  useEffect(() => { if (!open) { setError(''); setSuccess(''); } }, [open]);
  const locked = busy || pending || !connected;
  const numericAmount = Number(amount);
  const validAmount = Number.isSafeInteger(numericAmount) && numericAmount >= 1 && numericAmount <= MAX_ADMIN_CASH;
  const submit = async (action: AdminAbuseAction, message: string) => {
    if (locked || !eligible) return;
    setPending(true); setError(''); setSuccess('');
    try { await onAction(action); setSuccess(message); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Tindakan admin belum dapat diterapkan.'); }
    finally { setPending(false); }
  };
  const applyTarget = (type: 'protect_tax' | 'protect_cards' | 'release_jail' | 'skip_turn' | 'clear_effects', message: string) => {
    if (target) void submit({ type, playerId: target.id }, message);
  };
  const activeEffects = game.players.flatMap(player => {
    const effects = state?.effects[player.id];
    if (!effects || player.status !== 'active') return [];
    const labels = [
      effects.taxUntilLap !== undefined && effects.taxUntilLap > player.laps ? 'Bebas pajak sampai Gajian' : '',
      effects.cardsUntilLap !== undefined && effects.cardsUntilLap > player.laps ? 'Kebal semua kartu sampai Gajian' : '',
      effects.nextDice ? `Dadu ${contextNames[effects.nextDice.context].toLowerCase()} berikutnya: ${effects.nextDice.values.join(' + ')}` : '',
    ].filter(Boolean);
    return labels.length ? [{ player, labels }] : [];
  });

  if (!eligible) return null;
  return <>
    <section className={`abuse-bar${state?.enabled ? ' abuse-bar-active' : ''}`} aria-label="Kontrol admin privat">
      <div className="abuse-bar-title"><span className="abuse-mark"><SlidersHorizontal size={18} weight="duotone" /></span><div>
        <strong data-testid="admin-abuse-status">{state?.enabled ? 'Admin Abuse aktif' : state?.used ? 'Pernah memakai Admin Abuse' : 'Kontrol khusus admin'}</strong>
        <span>{state?.enabled ? `${activeEffects.length} pemain dengan efek aktif · hanya terlihat oleh admin` : state?.used ? 'Riwayat perubahan hanya terlihat oleh admin.' : 'Kontrol rahasia untuk admin yang ikut bermain.'}</span>
      </div></div>
      <button type="button" className="abuse-open" aria-haspopup="dialog" onClick={() => onOpenChange(true)}>Admin Abuse<SlidersHorizontal size={16} /></button>
    </section>
    {open && <Dialog title="Admin Abuse" className="abuse-dialog" onClose={() => onOpenChange(false)}>
      <p className="abuse-intro">Kontrol dan riwayat ini hanya terlihat oleh admin. Tindakan tidak mengirim pengumuman ke pemain lain; perubahan uang dan hasil permainan tetap berlaku.</p>
      {eligible && <label className="abuse-toggle" htmlFor={`${uid}-enabled`}><span><strong id={`${uid}-enabled-label`}>Aktifkan Admin Abuse</strong><small id={`${uid}-enabled-hint`}>Perlindungan berlaku sampai pemain melewati Gajian lagi.</small></span><input id={`${uid}-enabled`} type="checkbox" role="switch" aria-labelledby={`${uid}-enabled-label`} aria-describedby={`${uid}-enabled-hint`} checked={state?.enabled === true} disabled={locked} onChange={event => void submit({ type: 'toggle', enabled: event.target.checked }, event.target.checked ? 'Admin Abuse diaktifkan.' : 'Mode dimatikan. Perlindungan dan dadu yang belum dipakai dihapus.')} /></label>}
      {error && <p className="abuse-notice abuse-error" role="alert"><WarningCircle size={19} /><span>{error}</span></p>}
      {success && <p className="abuse-notice abuse-success" role="status"><CheckCircle size={18} /><span>{success}</span></p>}
      {eligible && state?.enabled && <>
        <div className="abuse-target"><label htmlFor={`${uid}-target`}>Pemain sasaran</label><select id={`${uid}-target`} value={targetId} onChange={event => { setTargetId(event.target.value); setSuccess(''); }} disabled={locked}>{activePlayers.map(player => <option key={player.id} value={player.id}>{player.name}{player.id === myPlayerId ? ' (kamu)' : ''}</option>)}</select>{target && <div className="abuse-target-wallet"><Avatar character={target.character} size="small" /><strong>{target.name}</strong><span>{money(target.cash)}</span></div>}</div>
        <fieldset className="abuse-group" disabled={locked || !target}>
          <legend><HandCoins size={19} weight="duotone" />Uang tunai</legend>
          <label htmlFor={`${uid}-cash`}>Nominal uang</label>
          <div className="abuse-money-input"><span>Rp</span><input id={`${uid}-cash`} type="number" inputMode="numeric" min={1} max={MAX_ADMIN_CASH} step={1} value={amount} onChange={event => setAmount(event.target.value)} aria-describedby={`${uid}-cash-hint`} /></div>
          <p id={`${uid}-cash-hint`} className="abuse-hint">Maksimal Rp100 juta per tindakan. Pengurangan berhenti pada saldo Rp0.</p>
          <div className="abuse-button-row"><Button disabled={locked || !validAmount || !target} onClick={() => target && void submit({ type: 'add_cash', playerId: target.id, amount: numericAmount }, `Uang ditambahkan ke ${target.name}.`)}><Plus size={17} />Tambah uang</Button><Button tone="secondary" disabled={locked || !validAmount || !target} onClick={() => target && void submit({ type: 'remove_cash', playerId: target.id, amount: numericAmount }, `Uang ${target.name} dikurangi.`)}><Minus size={17} />Kurangi uang</Button></div>
        </fieldset>
        <fieldset className="abuse-group" disabled={locked || !target}>
          <legend><ShieldCheck size={19} weight="duotone" />Perlindungan satu putaran</legend>
          <p className="abuse-hint">Berakhir saat melewati Gajian lagi. Kebal kartu juga melewatkan efek positif. Tagihan pajak yang sudah muncul serta tagihan lama dari versi sebelumnya tetap dibayar.</p>
          <div className="abuse-button-row"><Button tone="secondary" onClick={() => applyTarget('protect_tax', 'Bebas pajak sampai melewati Gajian lagi.')}><Receipt size={18} />Bebas pajak</Button><Button tone="secondary" onClick={() => applyTarget('protect_cards', 'Kebal semua kartu sampai melewati Gajian lagi.')}><Sparkle size={18} />Kebal semua kartu</Button></div>
        </fieldset>
        <fieldset className="abuse-group" disabled={locked || !target}>
          <legend><DiceFive size={19} weight="duotone" />Dadu berikutnya</legend>
          <label htmlFor={`${uid}-context`}>Konteks dadu</label><select id={`${uid}-context`} value={context} onChange={event => setContext(event.target.value as AdminDiceContext)}>{Object.entries(contextNames).filter(([value]) => value !== 'jail').map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select>
          <div className="abuse-dice-inputs">{[0, ...(['movement', 'jail'].includes(context) ? [1] : []), ...(context === 'movement' ? [2] : [])].map(index => <label key={index} htmlFor={`${uid}-die-${index}`}><span id={`${uid}-die-${index}-label`}>{index === 2 ? 'Pewaris (opsional)' : `Dadu ${index + 1}`}</span><select id={`${uid}-die-${index}`} aria-labelledby={`${uid}-die-${index}-label`} value={dice[index]} onChange={event => setDice(previous => previous.map((value, i) => index === i ? Number(event.target.value) : value))}>{index === 2 && <option value={0}>Tetap acak</option>}{dieValues.map(value => <option key={value} value={value}>{value}</option>)}</select></label>)}</div>
          <p className="abuse-hint">Sekali pakai pada lemparan baru. Hasil yang sudah terlihat tetap berlaku. Angka Pewaris dipakai hanya jika pemain menggunakan kartu dadu ketiga.</p>
          <Button tone="secondary" className="full-width" onClick={() => target && void submit({ type: 'rig_dice', playerId: target.id, context, values: context === 'movement' ? dice[2] ? [...dice] : dice.slice(0, 2) : context === 'jail' ? dice.slice(0, 2) : [dice[0]] }, `Dadu ${contextNames[context].toLowerCase()} berikutnya untuk ${target.name} sudah diatur.`)}><DiceFive size={19} />Atur dadu berikutnya</Button>
        </fieldset>
        <fieldset className="abuse-group" disabled={locked || !target}>
          <legend><SlidersHorizontal size={19} weight="duotone" />Kejutan lainnya</legend>
          <div className="abuse-extras"><Button tone="secondary" disabled={locked || !target?.jailed} onClick={() => applyTarget('release_jail', 'Pemain sudah bebas dari Lapas.')}><LockKeyOpen size={18} />Bebas Lapas</Button><Button tone="secondary" onClick={() => applyTarget('skip_turn', 'Satu giliran berikutnya akan dilewati.')}><FastForward size={18} />Lewati satu giliran</Button><Button tone="secondary" onClick={() => applyTarget('clear_effects', 'Perlindungan dan dadu terjadwal pemain sudah dihapus.')}><Eraser size={18} />Hapus efek admin</Button></div>
        </fieldset>
      </>}
      {eligible && !state?.enabled && <div className="abuse-empty"><SlidersHorizontal size={26} weight="duotone" /><p>Aktifkan mode untuk memilih pemain dan menggunakan kontrolnya.</p><small>Mematikan mode menghapus perlindungan dan dadu yang belum dipakai. Perubahan uang tetap berlaku.</small></div>}
      <section className="abuse-public-effects"><h3>Efek yang masih aktif <span>{activeEffects.length}</span></h3>{activeEffects.length ? <ul>{activeEffects.map(({ player, labels }) => <li key={player.id}><Avatar character={player.character} size="small" /><div><strong>{player.name}</strong>{labels.map(label => <span key={label}>{label}</span>)}</div></li>)}</ul> : <p className="abuse-hint">Belum ada perlindungan atau dadu yang menunggu dipakai.</p>}</section>
      <section className="abuse-history"><h3>Riwayat privat</h3>{state?.history.length ? <ol>{state.history.slice(-8).reverse().map(entry => <li key={entry.id}><span>#{entry.turn}</span><div><p>{entry.text}</p><small>{game.players.find(player => player.id === entry.actorId)?.name ?? 'Admin'}</small></div></li>)}</ol> : <p className="abuse-hint">Tindakan admin akan tercatat di sini secara privat.</p>}</section>
      {(busy || pending) && <span className="abuse-saving" role="status"><SpinnerGap size={16} className="spin" />Menyimpan perubahan…</span>}
      {!connected && <p className="abuse-notice abuse-error" role="status">Sambungkan kembali ke server untuk menggunakan kontrol admin.</p>}
    </Dialog>}
  </>;
}
