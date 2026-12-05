import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react';
import {
  DiceFive, House, Lightning, Sparkle, Car, Receipt, LockKey, Money,
  Gift, ShieldCheck, Briefcase, FileText, UsersThree, Storefront, Planet,
  Smiley, Bank, X, ArrowRight, Crown,
  BatteryLow, Megaphone, HandCoins, HandHeart, Umbrella, Wallet, QrCode,
  ShoppingBag, Train, GraduationCap, Wrench, CloudRain, DeviceMobile, Swap, ArrowSquareOut,
  BellRinging, WarningDiamond, CheckCircle,
  XCircle, Trophy, Question, Prohibit, Gavel, CraneTower, Hammer, Printer,
  BowlFood, CheckSquare, RoadHorizon, MagicWand, Certificate, ChartLineDown, Cpu,
  Armchair, SunHorizon, Alien, CurrencyCircleDollar, GasPump,
} from '@phosphor-icons/react';
import type { Card, Effect } from '../../../packages/game/src/types';
import { NEWS_SOURCES } from '../../../packages/content/src/index';
import { useCardCatalog } from './CardCatalog';

export const CHARACTERS = [
  { name: 'Si Paling Santai', color: '#9a3e29', light: '#f8dfd0', Icon: Armchair },
  { name: 'Pejuang Gajian', color: '#2d624f', light: '#dae9dc', Icon: Briefcase },
  { name: 'Anak Senja', color: '#805e13', light: '#f6e9c5', Icon: SunHorizon },
  { name: 'Warga Antimainstream', color: '#675080', light: '#e9e0f0', Icon: Alien },
  { name: 'Optimis Dulu', color: '#32617b', light: '#dcebf1', Icon: Smiley },
];
const icons: Record<string, typeof DiceFive> = {
  house: House, property: House, home: House, start: CurrencyCircleDollar, gajian: CurrencyCircleDollar,
  takdir: Sparkle, musibah: Lightning, toll: RoadHorizon, tax: Receipt, court: Gavel,
  jail: LockKey, pungli: HandCoins, pertamina: GasPump, fuel: GasPump, money: Money, gift: Gift, shield: ShieldCheck,
  briefcase: Briefcase, work: Briefcase, file: FileText, community: UsersThree,
  social: UsersThree, digital: Cpu, bureaucracy: FileText, economy: ChartLineDown,
  storefront: Storefront, warung: Storefront, transport: Car, travel: Car, planet: Planet,
  dice: DiceFive, bank: Bank, crown: Crown, lock: LockKey, battery: BatteryLow, megaphone: Megaphone,
  coins: HandCoins, care: HandHeart, umbrella: Umbrella, wallet: Wallet,
  qris: QrCode, shopping: ShoppingBag, train: Train, school: GraduationCap,
  repair: Wrench, rain: CloudRain, phone: DeviceMobile, swap: Swap,
  notification: BellRinging, warning: WarningDiamond, danger: WarningDiamond,
  success: CheckCircle, failure: XCircle, outcome: DiceFive, win: Trophy,
  stop: Prohibit, gain: HandCoins, pay: Wallet, justice: Gavel,
  construction: CraneTower, mining: Hammer, print: Printer, food: BowlFood,
  vote: CheckSquare, road: RoadHorizon, magic: MagicWand, certificate: Certificate,
};
export function GameIcon({ name, size = 22, weight = 'bold', ...rest }: { name: string; size?: number; weight?: 'regular' | 'bold' | 'fill' | 'duotone'; className?: string }) {
  const key = name.trim().toLowerCase();
  const Icon = icons[key] || Question;
  return <Icon size={size} weight={weight} aria-hidden="true" data-icon={key} {...rest} />;
}
export function Avatar({ character, size = 'normal', active = false }: { character: number; size?: 'small' | 'normal' | 'large'; active?: boolean }) {
  const c = CHARACTERS[character % CHARACTERS.length] || CHARACTERS[0];
  return <span className={`avatar avatar-${size} ${active ? 'avatar-active' : ''}`} style={{ '--pawn': c.color, '--pawn-light': c.light } as CSSProperties}><c.Icon size={size === 'small' ? 16 : size === 'large' ? 29 : 23} weight="bold" aria-hidden="true" /></span>;
}
const cardIcons: Record<string, string> = {
    arisan: 'coins', 'reshuffle-kabinet': 'swap', 'doa-orang-tua': 'care',
    'main-dukun': 'magic', 'arus-balik': 'swap', 'baterai-sekarat': 'battery',
    pewaris: 'crown', psn: 'construction', sengketa: 'justice', 'gubernur-foya': 'bank',
    'bedah-rumah': 'house', 'tambang-ilegal': 'mining', 'tanah-kosong': 'certificate', sbmptn: 'school',
    fotokopi: 'print', antrean: 'community', loket: 'file', kwitansi: 'tax', thr: 'gift',
    pesanan: 'shopping', qris: 'qris', viral: 'megaphone', payung: 'umbrella',
    'kerja-bakti': 'care', dompet: 'wallet', 'loker-valid': 'work', rekomendasi: 'community',
    stasiun: 'train', 'kos-dekat': 'house', 'hujan-reda': 'umbrella', ongkir: 'gift',
    'pasar-kaget': 'storefront', 'warga-sigap': 'community', 'nasi-bungkus': 'food',
    tumpangan: 'transport', kembalian: 'coins', lembur: 'work', pompa: 'repair',
    'naik-kelas': 'storefront', 'jalur-sepi': 'road', 'rupiah-melemah': 'economy',
    'digoreng-netizen': 'megaphone', pemilu: 'vote', 'kena-hoaks': 'phone',
    'awas-boomers': 'stop', groundbreaking: 'construction', 'macet-total': 'transport',
    'salah-masuk-tol': 'toll', berkas: 'file', sistem: 'phone', biaya: 'tax',
    kurir: 'shopping', otp: 'phone', pinjol: 'wallet', loker: 'work', order: 'shopping',
    bengkel: 'repair', terendam: 'rain', bocor: 'rain', 'macet-harian': 'train',
    'kos-naik': 'house', darurat: 'care', 'salah-scan': 'qris',
    'kehabisan-bensin': 'pertamina', 'qr-mypertamina': 'qris', 'isu-oplosan': 'pertamina',
    'antrean-solar': 'transport', 'pertalite-habis': 'pertamina', 'spbu-angkut-bensin': 'pertamina',
    'razzia-jeriken': 'pertamina', 'poin-mypertamina': 'gift', 'spbu-rest-area': 'pertamina',
    'tangki-penuh-pertamax': 'pertamina',
};
export function cardIconName(card: Card): string {
  return icons[card.icon.toLowerCase()] ? card.icon.toLowerCase() : cardIcons[card.id.replace(/^baru-/, '')] ?? card.deck;
}
export const money = (amount: number) => `Rp${new Intl.NumberFormat('id-ID').format(amount)}`;
export const compact = (amount: number) => amount >= 1_000_000 ? `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(amount / 1_000_000)} jt` : `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(amount / 1000)} rb`;
export function Button({ children, tone = 'primary', className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'primary' | 'secondary' | 'danger' | 'ghost' }) {
  return <button type="button" className={`button button-${tone} ${className}`} {...props}>{children}</button>;
}
export function Dialog({ title, children, onClose, className = '', dismissible = true }: { title: string; children: ReactNode; onClose: () => void; className?: string; dismissible?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const mounted = useRef(false);
  const returnFocus = useRef(document.activeElement as HTMLElement | null);
  const titleId = useId();
  useEffect(() => { const d = ref.current; mounted.current = true; d?.setAttribute('closedby', dismissible ? 'any' : 'none'); d?.showModal(); return () => { mounted.current = false; if (d?.open) d.close(); queueMicrotask(() => { if (!document.querySelector('dialog[open]') && returnFocus.current?.isConnected) returnFocus.current.focus({ preventScroll: true }); }); }; }, [dismissible]);
  return <dialog ref={ref} className={`dialog ${className}`} aria-labelledby={titleId} onClose={event => {
    // StrictMode can reopen the element before a cleanup's queued close event arrives.
    if (mounted.current && !event.currentTarget.open) onClose();
  }} onCancel={e => { e.preventDefault(); if (dismissible) onClose(); }} onClick={e => {
    if (!dismissible || e.target !== e.currentTarget) return;
    const bounds = e.currentTarget.getBoundingClientRect();
    if (e.clientX < bounds.left || e.clientX > bounds.right || e.clientY < bounds.top || e.clientY > bounds.bottom) onClose();
  }}>
    <div className="dialog-header"><h2 id={titleId}>{title}</h2>{dismissible && <button className="icon-button" onClick={onClose} aria-label="Tutup"><X size={22} /></button>}</div>
    {children}
  </dialog>;
}
export function Dice({ value, index = 0 }: { value: number; index?: number }) {
  const dots: Record<number, number[]> = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  return <span className={`die die-${index} ${dots[value] ? '' : 'die-empty'}`} role="img" aria-label={`Dadu ${index + 1}: ${dots[value] ? value : 'belum dilempar'}`} style={{ '--die-tilt': index % 2 ? '9deg' : '-9deg' } as CSSProperties}>{Array.from({ length: 9 }, (_, n) => <i key={n} aria-hidden="true" className={(dots[value] || []).includes(n + 1) ? 'dot-visible' : ''} />)}</span>;
}
export function EffectText({ effects }: { effects: Effect[] }) {
  const { tileById } = useCardCatalog();
  return <div className="effect-list">{effects.map((e, i) => {
    switch (e.type) {
      case 'gain': return <p key={i}><strong className="text-green">Terima {money(e.amount)}</strong>{e.from === 'each' ? ' dari setiap warga lain.' : ' dari Negara.'}</p>;
      case 'pay': return <p key={i}><strong className="text-red">Bayar {money(e.amount)}</strong>{e.to === 'each' ? ' kepada setiap warga lain.' : e.to === 'player' ? ' kepada warga pilihan.' : ' ke Negara.'}</p>;
      case 'pay_percent': return <p key={i}>Negara mengambil <strong>{e.percent}% uang tunaimu.</strong></p>;
      case 'roll': return <div className="roll-outcomes" key={i}>{e.outcomes.map((o, j) => <div className="roll-outcome" key={j}><span className="roll-values">{o.values.join(' · ')}</span><div><p>{o.text}</p><EffectText effects={o.effects} /></div></div>)}</div>;
      case 'choice': return <div key={i} className="effect-choices">{e.options.map(o => <div key={o.id}><strong>{o.label}</strong><p>{o.description}</p><EffectText effects={o.effects} /></div>)}</div>;
      case 'hold': return <p key={i}>Simpan kartu. {e.card === 'shield' ? 'Sekali pakai: batalkan satu Musibah yang baru kamu tarik, sebelum efeknya berjalan.' : e.card === 'dukun' ? 'Ubah satu dadu gerak menjadi angka 1–6 sebelum konfirmasi langkah.' : 'Pakai sebelum lempar untuk menambahkan satu dadu gerak. Ketiga dadu menentukan jumlah langkah.'}</p>;
      case 'skip': return <p key={i}>Lewati {e.turns} giliran berikutnya secara otomatis.</p>;
      case 'move': return <p key={i}>Pindah ke <strong>{e.target === 'nearest_toll' ? 'gerbang tol berikutnya searah jarum jam' : tileById[e.target]?.name ?? e.target.replaceAll('-', ' ')}</strong>, tanpa gaji. {e.resolve ? e.target === 'nearest_toll' ? <>Bayar {money(500_000)} ke Negara, lalu pindah satu gerbang lagi tanpa efek tujuan atau gaji.</> : e.target === 'pertamina' ? <>Berjalan dari petak yang disinggahi ke Pertamina dan bayar bensin Rp16.000 per liter sesuai jumlah dadu.</> : 'Jalankan efek petak tujuan.' : 'Efek petak tujuan tidak dijalankan.'}</p>;
      case 'reverse': return <p key={i}>Semua warga berjalan mundur selama {e.rounds} ronde meja, tanpa gaji.</p>;
      case 'build_ban': return <p key={i}>Pembelian tanah dan pembangunan ditutup selama {e.rounds} ronde meja.</p>;
      case 'seize': return <p key={i}>{e.which === 'empty' ? 'Tanah tanpa bangunan' : 'Tanah termahal'} {e.scope === 'all' ? 'semua warga' : 'milikmu'} disita Negara{e.toll ? ' dan berubah menjadi jalan tol' : ''}.</p>;
      case 'steal': return <p key={i}>Pilih dan ambil satu sertifikat warga lain, beserta bangunannya.</p>;
      case 'free_build': return <p key={i}>Pilih tanahmu untuk mendapat {e.level === 2 ? 'Rumah OKB' : 'Rumah Subsidi'} gratis.</p>;
      case 'remove_house': return <p key={i}>Pilih satu bangunanmu untuk dilepas tanpa ganti rugi.</p>;
      case 'swap_positions': return <p key={i}>Semua warga bertukar posisi. Efek petak baru tidak terpicu.</p>;
      case 'swap_player': return <p key={i}>Tukar posisi dengan warga pilihan; jalankan petak barumu.</p>;
      case 'bekasi': return <p key={i}>Terbang ke Planet Bekasi, lewati satu giliran secara otomatis, lalu kembali ke posisi sebelumnya tanpa efek petak.</p>;
      default: return null;
    }
  })}{effects.length === 0 && <p>Tidak ada biaya tambahan. Hari ini kamu selamat.</p>}</div>;
}
export function CardDetails({ card, onClose }: { card: Card; onClose: () => void }) {
  const newsSources = (card.newsSourceIds || []).flatMap(id => NEWS_SOURCES[id] ? [NEWS_SOURCES[id]] : []);
  const ruleBoundary = newsSources.length ? card.text.indexOf('Efek permainan:') : -1;
  return <Dialog title={card.title} onClose={onClose} className={`card-dialog ${card.deck}`}>
    <div className="card-dialog-art"><GameIcon name={cardIconName(card)} size={58} /><span>{card.deck === 'takdir' ? 'HIDUP DI +62' : 'JADI WARGA +62'}</span>{card.stop && <b className="stop-badge">STOP</b>}</div>
    {card.sentiment && <span className={`card-sentiment card-sentiment-${card.sentiment}`}><GameIcon name={card.sentiment === 'positive' ? 'care' : 'musibah'} size={14} />{card.sentiment === 'positive' ? 'EFEK MENGUNTUNGKAN' : 'EFEK MERUGIKAN'}</span>}
    <p className="card-flavor" data-testid={ruleBoundary >= 0 ? 'card-news-context' : undefined}>{ruleBoundary >= 0 ? card.text.slice(0, ruleBoundary).trim() : card.text}</p>
    {ruleBoundary >= 0 && <h3>Efek permainan</h3>}<EffectText effects={card.effects} />
    {newsSources.length > 0 && <aside className="card-news"><h3><GameIcon name="megaphone" size={17} />Konteks berita</h3><p>Ringkasan merujuk sumber berikut. Nominal, dadu, dan konsekuensi setelah “Efek permainan” adalah aturan papan.</p><ul>{newsSources.map(source => <li key={source.url}><a href={source.url} target="_blank" rel="noopener noreferrer"><span><small>{source.outlet} · {new Date(source.publishedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}</small><strong>{source.title}</strong></span><ArrowSquareOut size={16} /></a></li>)}</ul></aside>}
    <div className="source-note"><span>{card.source === 'pdf' ? 'Dari laporan permainan' : card.source === 'original' ? 'Kartu original edisi web' : 'Adaptasi edisi web'}</span><p>{card.sourceNote}</p></div>
    <Button tone="secondary" onClick={onClose} className="full-width">Mengerti <ArrowRight size={18} /></Button>
  </Dialog>;
}
