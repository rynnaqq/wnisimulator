import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { ArrowLeft, ArrowRight, BookOpen, Cards, DiceFive, Eye, EyeSlash, LockKey, SignOut, SpinnerGap, User, UsersThree, WarningCircle } from '@phosphor-icons/react';
import { accountUsername, displayUsername, normalizeUsername, usernameEmail, usernameFromEmail } from '../../../packages/accounts/src/identity';
import { backendConfig } from './backend-config';
import { supabase } from './supabase';
import { Button, CardDetails, Dialog, GameIcon } from './ui';
import type { Card } from '../../../packages/game/src/types';
import type { AdminAccess, CardCopies } from '../../../packages/admin/src/types';
import { invokeAdmin } from './admin-api';
import { AdminBadge } from './AdminBadge';
import { ThemeToggle } from './Preferences';
import './auth.css';

const Library = lazy(() => import('./Library').then(module => ({ default: module.Library })));
const Rules = lazy(() => import('./Library').then(module => ({ default: module.Rules })));
type AccountCode = 'VALIDATION' | 'USERNAME_TAKEN' | 'RATE_LIMITED' | 'RETRYABLE';
interface AccountResponse { ok: boolean; code?: AccountCode; error?: string; retryAfterSeconds?: number }

interface AuthState {
  session: Session | null;
  actor: { id: string; name: string } | null;
  loading: boolean;
  error: string;
  isAdmin: boolean;
  showAdminBadge: boolean;
  suspended: boolean;
  cardCopies: CardCopies;
  refreshAccess: () => Promise<void>;
  setBadgeVisibility: (visible: boolean) => Promise<void>;
  signOut: () => Promise<void>;
  prepareSignIn: () => void;
}
const EMPTY_COPIES: CardCopies = {};
const Context = createContext<AuthState>({ session: null, actor: null, loading: true, error: '', isAdmin: false, showAdminBadge: true, suspended: false, cardCopies: EMPTY_COPIES, refreshAccess: async () => {}, setBadgeVisibility: async () => {}, signOut: async () => {}, prepareSignIn: () => {} });
export const useAuth = () => useContext(Context);

function clearLegacyRecoveryMarker() {
  try { sessionStorage.removeItem('wni-password-recovery'); } catch { /* Storage restrictions must not prevent login. */ }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const manualLogout = useRef(false);
  const authIntent = useRef(0);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [error, setError] = useState('');
  const [access, setAccess] = useState<(AdminAccess & { userId: string; copies: CardCopies }) | null>(null);
  const currentUser = useRef<string | undefined>(undefined);
  const accessEpoch = useRef(0);
  const savingBadge = useRef(false);
  currentUser.current = session?.user.id;
  const refreshAccess = useCallback(async () => {
    const userId = session?.user.id;
    if (!userId || !supabase || savingBadge.current) return;
    const epoch = accessEpoch.current;
    try {
    const response = await invokeAdmin({ action: 'me' });
    if (currentUser.current !== userId || epoch !== accessEpoch.current || savingBadge.current) return;
    if (response.ok && response.access) setAccess({ ...response.access, userId, copies: response.cardCopies ?? EMPTY_COPIES });
    else if (response.code === 'INVALID_SESSION' || response.code === 'FORBIDDEN') setAccess(null);
    } catch { /* A temporary role lookup failure must not interrupt a playable connection. */ }
  }, [session?.user.id, session?.access_token]);
  const setBadgeVisibility = useCallback(async (showAdminBadge: boolean) => {
    const userId = session?.user.id;
    if (!userId || !supabase) throw new Error('Masuk kembali untuk mengatur badge.');
    if (savingBadge.current) return;
    savingBadge.current = true;
    accessEpoch.current++;
    try {
      const response = await invokeAdmin({ action: 'badge-visibility', showAdminBadge });
      if (currentUser.current !== userId) return;
      if (!response.ok || !response.access) {
        if (response.code === 'INVALID_SESSION' || response.code === 'FORBIDDEN') setAccess(null);
        throw new Error(response.error || 'Badge belum dapat disimpan. Coba lagi.');
      }
      setAccess({ ...response.access, userId, copies: response.cardCopies ?? EMPTY_COPIES });
    } finally {
      savingBadge.current = false;
      accessEpoch.current++;
    }
  }, [session?.user.id]);
  useEffect(() => {
    if (!session) { setAccess(null); return; }
    void refreshAccess();
    const refresh = () => { if (document.visibilityState !== 'hidden') void refreshAccess(); };
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [refreshAccess, session?.user.id]);
  useEffect(() => {
    clearLegacyRecoveryMarker();
    if (!supabase) return;
    let alive = true;
    const initialIntent = authIntent.current;
    const adoptSession = (next: Session | null) => {
      if (!alive || manualLogout.current) return;
      setSession(next);
    };
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => {
      adoptSession(next);
      clearLegacyRecoveryMarker();
    });
    void (async () => {
      try {
        const { data, error: failure } = await supabase.auth.getSession();
        if (!alive || initialIntent !== authIntent.current || manualLogout.current) return;
        if (data.session) adoptSession(data.session);
        else if (failure) setError(authError(failure));
      } catch {
        if (alive) setError('Sesi login belum dapat diperiksa. Muat ulang untuk mencoba lagi.');
      } finally {
        if (alive) setLoading(false);
        clearLegacyRecoveryMarker();
      }
    })();
    return () => { alive = false; subscription.unsubscribe(); };
  }, []);
  const signOut = useCallback(async () => {
    manualLogout.current = true;
    authIntent.current++;
    setSession(null); setAccess(null); setLoading(false);
    const results = await Promise.allSettled([
      supabase?.auth.signOut({ scope: 'local' }).then(result => { if (result.error) throw result.error; }) ?? Promise.resolve(),
    ]);
    setSession(null);
    setAccess(null);
    const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');
    if (failed) throw failed.reason;
  }, []);
  const prepareSignIn = useCallback(() => { manualLogout.current = false; authIntent.current++; }, []);
  const verified = access?.userId === session?.user.id ? access : null;
  const actor = session ? { id: session.user.id, name: accountUsername(session.user) ?? session.user.id } : null;
  return <Context.Provider value={{ session, actor, loading, error, isAdmin: verified?.isAdmin === true && !verified.suspended, showAdminBadge: verified?.showAdminBadge !== false, suspended: verified?.suspended === true, cardCopies: verified?.copies ?? EMPTY_COPIES, refreshAccess, setBadgeVisibility, signOut, prepareSignIn }}>{children}</Context.Provider>;
}

export function AuthBoundary({ children }: { children: ReactNode }) {
  const auth = useAuth();
  if (backendConfig.mode === 'socket') return children;
  if (auth.loading || !auth.actor) return <AuthPage />;
  if (auth.suspended) return <main className="main-content"><section className="room-panel"><h1>Akun sedang dibatasi.</h1><p>Akses permainan akun ini dibatasi oleh admin. Kamu bisa memeriksa status kembali atau keluar akun.</p><Button onClick={() => void auth.refreshAccess()}>Periksa status</Button><AccountButton /></section></main>;
  return children;
}

function authError(error: { message?: string; code?: string }): string {
  switch (error.code) {
    case 'invalid_credentials': return 'Username atau password belum cocok. Periksa lagi, ya.';
    case 'over_request_rate_limit': return 'Terlalu banyak percobaan. Tunggu sebentar sebelum mencoba lagi.';
    case 'weak_password': return 'Password belum cukup kuat. Gunakan minimal 8 karakter.';
    case 'validation_failed': return 'Periksa kembali username dan password yang kamu masukkan.';
    default: return /fetch|network|timeout/i.test(error.message || '') ? 'Koneksi belum sampai. Periksa internetmu lalu coba lagi.' : 'Permintaan belum berhasil. Coba lagi dalam beberapa saat.';
  }
}

function accountError(response: AccountResponse | null): string {
  switch (response?.code) {
    case 'USERNAME_TAKEN': return 'Username ini sudah dipakai. Coba username lain.';
    case 'RATE_LIMITED': return response.retryAfterSeconds
      ? `Terlalu banyak percobaan. Coba lagi dalam ${response.retryAfterSeconds} detik.`
      : 'Terlalu banyak percobaan. Tunggu sebentar sebelum mencoba lagi.';
    case 'VALIDATION': return 'Periksa kembali username dan password yang kamu masukkan.';
    case 'RETRYABLE': return 'Layanan akun sedang sibuk. Coba lagi dalam beberapa saat.';
    default: return 'Permintaan akun belum berhasil. Coba lagi dalam beberapa saat.';
  }
}

class AccountRequestError extends Error {}

async function invokeAccount(body: { action: 'register'; username: string; password: string }) {
  if (!supabase) throw new AccountRequestError('Layanan akun belum terhubung.');
  const { data, error } = await supabase.functions.invoke<AccountResponse>('accounts', { body });
  if (!error && data?.ok) return;
  let response = data ?? null;
  const context = (error as { context?: unknown } | null)?.context;
  if (context instanceof Response) {
    try {
      const payload = await context.json();
      if (payload && typeof payload === 'object') response = payload as AccountResponse;
    } catch { /* Platform errors without JSON use the generic safe message. */ }
  }
  throw new AccountRequestError(accountError(response));
}

async function upgradeLegacyDisplayUsername(rawUsername: string, user: Session['user'] | null) {
  if (!supabase || !user || typeof user.user_metadata?.display_username === 'string') return;
  const display = displayUsername(rawUsername);
  const canonical = usernameFromEmail(user.email);
  if (!display || !canonical || normalizeUsername(display) !== canonical) return;
  try {
    const { error } = await supabase.auth.updateUser({ data: { display_username: display } });
    if (!error) await supabase.auth.refreshSession();
  } catch { /* An optional display-name upgrade must not turn a successful login into a failure. */ }
}

export function Brand() {
  return <span className="brand"><span className="brand-die"><DiceFive size={32} weight="fill" /></span><span><b>WNI<span className="brand-dot">.</span></b><small>SIMULATOR</small></span></span>;
}

function AuthPage() {
  const auth = useAuth();
  const [reduceMotion] = useState(() => { try { return localStorage.getItem('wni-reduced-motion') === 'true'; } catch { return false; } });
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [view, setView] = useState<'auth' | 'cards' | 'rules'>('auth');
  const [card, setCard] = useState<Card | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const initialRender = useRef(true);
  useEffect(() => {
    if (initialRender.current) { initialRender.current = false; return; }
    heading.current?.focus();
  }, [mode]);
  useEffect(() => {
    setError('');
    setPassword('');
    setVisible(false);
  }, [mode]);

  const tab = (next: typeof mode) => {
    if (busy) return;
    setMode(next);
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || busy) return;
    const display = displayUsername(username);
    if (!display) {
      setError('Username harus 3–24 karakter dan hanya berisi huruf, angka, atau garis bawah.');
      return;
    }
    if (mode !== 'login' && (password.length < 8 || password.length > 128)) {
      setError('Password harus terdiri dari 8–128 karakter.');
      return;
    }
    setBusy(true); setError('');
    auth.prepareSignIn();
    try {
      if (mode === 'login') {
        const { data, error: failure } = await supabase.auth.signInWithPassword({ email: usernameEmail(display), password });
        if (failure) throw failure;
        await upgradeLegacyDisplayUsername(display, data.user);
      } else if (mode === 'signup') {
        await invokeAccount({ action: 'register', username: display, password });
        const { error: failure } = await supabase.auth.signInWithPassword({ email: usernameEmail(display), password });
        if (failure) throw failure;
      }
    } catch (failure) {
      setError(failure instanceof AccountRequestError ? failure.message : authError(failure as { message?: string; code?: string }));
    } finally { setBusy(false); }
  };

  const passwordId = mode === 'login' ? 'current-password' : 'new-password';
  return <div className="auth-app" data-reduced-motion={reduceMotion || undefined}>
    <a className="skip-link" href="#auth-main">Langsung ke halaman masuk</a>
    <header className="auth-masthead"><button aria-label="WNI Simulator, halaman masuk" onClick={() => setView('auth')}><Brand /></button><nav aria-label="Kenali permainan"><ThemeToggle /><button onClick={() => setView('cards')} aria-current={view === 'cards' ? 'page' : undefined}><Cards size={18} weight="duotone" />Kartu kehidupan</button><button onClick={() => setView('rules')} aria-current={view === 'rules' ? 'page' : undefined}><BookOpen size={18} weight="duotone" />Cara main</button>{view !== 'auth' && <Button tone="secondary" onClick={() => setView('auth')}>Masuk <ArrowRight size={16} /></Button>}</nav></header>
    {view === 'auth' ? <main id="auth-main" className="auth-layout">
      <section className="auth-story" aria-label="Tentang WNI Simulator"><h1>Hidup berat.<br />Mainnya <span>bareng.</span></h1><p className="auth-story-copy">Main sendiri lawan komputer atau ajak teman. Bangun aset, hadapi kejutan, dan sisakan ruang untuk ketawa.</p>
        <div className="auth-art" aria-hidden="true"><div className="auth-player-pass"><span>KARTU PEMAIN</span><div className="auth-pass-content"><span className="auth-pass-icon"><GameIcon name="community" size={42} weight="fill" /></span><div><b>WARGA +62</b><small>Status: masih bertahan</small></div></div><div className="auth-pass-bottom"><i /><span>BERLAKU SEUMUR PERMAINAN</span></div></div><img src="/art/kampung-cutout.webp" alt="" width="960" height="640" fetchPriority="high" /><span className="auth-stamp">NASIB<br /><strong>DIACAK</strong><GameIcon name="dice" size={22} /></span></div>
        <div className="auth-story-note"><UsersThree size={19} weight="duotone" /><span>2–5 pemain</span><span className="auth-note-dot">·</span><LockKey size={16} weight="duotone" /><span>Ruang privat</span></div>
      </section>
      <section className="auth-form-section" aria-labelledby="auth-heading"><div className="auth-form-card">
        <span className="auth-form-icon" aria-hidden="true"><GameIcon name={mode === 'signup' ? 'community' : 'dice'} size={27} /></span>
        
        <h2 id="auth-heading" ref={heading} tabIndex={-1}>{auth.loading ? 'Sebentar, ya.' : mode === 'signup' ? 'Daftar jadi warga.' : 'Warga, silakan masuk.'}</h2>
        <p className="auth-form-intro">{auth.loading ? 'Sedang memeriksa sesi akunmu.' : mode === 'signup' ? 'Buat username dan password untuk mulai bermain.' : 'Temanmu menunggu. Masuk untuk membuat atau bergabung ke ruang bermain.'}</p>
        {auth.loading ? <div className="auth-loading" role="status"><SpinnerGap size={26} className="spin" />Memeriksa akun…</div> : <>
          <div className="auth-tabs" aria-label="Pilihan akun"><button className={mode === 'login' ? 'selected' : ''} aria-pressed={mode === 'login'} onClick={() => tab('login')} disabled={busy}>Masuk</button><button className={mode === 'signup' ? 'selected' : ''} aria-pressed={mode === 'signup'} onClick={() => tab('signup')} disabled={busy}>Buat akun</button></div>
          {!backendConfig.configured && <div className="auth-setup" role="status"><WarningCircle size={22} weight="duotone" /><p><strong>Meja sedang disiapkan.</strong>Login akan tersedia setelah pemilik game menghubungkan layanan akun.</p></div>}
          <form className="auth-form" onSubmit={submit} aria-busy={busy}>
            <div className="auth-field"><label htmlFor="username">Username</label><div className="auth-input-wrap"><User size={20} weight="duotone" /><input id="username" name="username" type="text" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="contoh: Warga_62" required minLength={3} maxLength={24} value={username} onChange={event => setUsername(event.target.value)} disabled={busy} aria-describedby="username-hint" /></div><small id="username-hint">3–24 karakter: huruf, angka, dan garis bawah. Huruf besar dan kecil tetap tampil sesuai pendaftaran.</small></div>
            <div className="auth-field"><div className="auth-label-row"><label htmlFor={passwordId}>Password</label></div><div className="auth-input-wrap"><LockKey size={20} weight="duotone" /><input id={passwordId} name="password" type={visible ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder={mode === 'login' ? 'Password akunmu' : 'Minimal 8 karakter'} required minLength={mode === 'login' ? 1 : 8} maxLength={128} value={password} onChange={event => setPassword(event.target.value)} disabled={busy} aria-describedby={mode !== 'login' ? 'password-hint' : undefined} /><button type="button" className="password-toggle" aria-label={visible ? 'Sembunyikan password' : 'Tampilkan password'} aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? <EyeSlash size={20} /> : <Eye size={20} />}</button></div>{mode !== 'login' && <small id="password-hint">Gunakan 8–128 karakter. Password yang unik lebih aman.</small>}</div>
            {(error || auth.error) && <p className="auth-feedback auth-error" role="alert"><WarningCircle size={20} weight="duotone" /><span>{error || auth.error}</span></p>}
            <Button type="submit" className="full-width auth-submit" disabled={busy || !backendConfig.configured}>{busy ? <><SpinnerGap size={20} className="spin" />Sebentar…</> : <>{mode === 'signup' ? 'Daftar akun' : 'Masuk & mulai main'}<ArrowRight size={19} /></>}</Button>
          </form>
          <p className="auth-footnote"><LockKey size={14} weight="duotone" />Username dipakai untuk masuk. Simpan password akunmu dengan aman.</p>
        </>}
      </div><p className="auth-under-card">Aset bisa pindah tangan. Pertemanan semoga tetap utuh.</p></section>
    </main> : <main id="auth-main" className="main-content auth-public-page"><button className="auth-back" onClick={() => setView('auth')}><ArrowLeft size={17} />Kembali ke halaman masuk</button><Suspense fallback={<p role="status">Menyiapkan panduan…</p>}>{view === 'cards' ? <Library onCard={setCard} /> : <Rules onPlay={() => setView('auth')} />}</Suspense></main>}
    <footer className="auth-footer"><span>Dibuat untuk warga yang masih mencoba.</span><span>Adaptasi web · Hecticholic Studio</span></footer>
    {card && <CardDetails card={card} onClose={() => setCard(null)} />}
  </div>;
}

export function AccountDialog({ onClose, beforeSignOut }: { onClose: () => void; beforeSignOut?: () => Promise<void> }) {
  const auth = useAuth();
  const [busy, setBusy] = useState(false);
  const [badgeBusy, setBadgeBusy] = useState(false);
  const [error, setError] = useState('');
  const badgeId = useId();
  const username = auth.actor?.name ?? 'Akun warga';
  const changeBadge = async (visible: boolean) => {
    if (busy || badgeBusy) return;
    setBadgeBusy(true); setError('');
    try { await auth.setBadgeVisibility(visible); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Badge belum dapat disimpan. Coba lagi.'); }
    finally { setBadgeBusy(false); }
  };
  const signOut = async () => {
    setBusy(true);
    setError('');
    try {
      if (beforeSignOut) {
        try { await beforeSignOut(); }
        catch { setError('Ruang belum bisa ditinggalkan. Periksa koneksi lalu coba keluar akun lagi.'); return; }
      }
      await auth.signOut();
      onClose();
    } catch { setError('Belum bisa keluar akun. Periksa koneksi lalu coba lagi.'); }
    finally { setBusy(false); }
  };
  return <Dialog title="Akun warga." onClose={onClose}>
    <div className="account-identity"><User size={24} weight="duotone" /><span>{username}</span>{auth.isAdmin && auth.showAdminBadge && <AdminBadge />}</div>
    <p className="settings-intro">Kursimu terhubung ke akun ini.{beforeSignOut ? ' Keluar akun juga akan meninggalkan ruang yang sedang kamu ikuti.' : ' Pakai akun yang sama saat kembali bermain.'}</p>
    {auth.isAdmin && <label className="account-badge-setting" htmlFor={badgeId}>
      <span className="account-badge-icon">{auth.showAdminBadge ? <Eye size={22} weight="duotone" /> : <EyeSlash size={22} weight="duotone" />}</span>
      <span className="account-badge-copy"><strong id={`${badgeId}-label`}>Tampilkan badge admin</strong><small id={`${badgeId}-hint`}>Tampil di profil dan meja bermain. Saat disembunyikan, hak admin tetap aktif.</small><span>{badgeBusy ? 'Menyimpan…' : auth.showAdminBadge ? 'Badge terlihat' : 'Badge disembunyikan'}</span></span>
      <input id={badgeId} type="checkbox" role="switch" aria-labelledby={`${badgeId}-label`} aria-describedby={`${badgeId}-hint`} checked={auth.showAdminBadge} disabled={busy || badgeBusy} onChange={event => void changeBadge(event.target.checked)} />
    </label>}
    <p className="account-note">{beforeSignOut ? 'Keluar saat bermain berarti menyerah. Pemain lain tetap melanjutkan; pemilik room digantikan otomatis.' : 'Username akunmu otomatis menjadi nama pemain di meja.'}</p>
    {error && <p role="alert" className="text-red">{error}</p>}
    <Button className="full-width" tone="secondary" disabled={busy || badgeBusy} onClick={signOut}>{busy ? <SpinnerGap size={18} className="spin" /> : <SignOut size={18} />}Keluar akun</Button>
  </Dialog>;
}

export function AccountButton({ beforeSignOut }: { beforeSignOut?: () => Promise<void> } = {}) {
  const { actor, isAdmin, showAdminBadge } = useAuth();
  const [open, setOpen] = useState(false);
  if (backendConfig.mode !== 'supabase' || !actor) return null;
  return <><button className={isAdmin && showAdminBadge ? "icon-button account-admin-button" : "icon-button"} aria-label={isAdmin ? "Akun admin" : "Akun warga"} title={isAdmin ? "Akun admin" : "Akun warga"} onClick={() => setOpen(true)}>{isAdmin && showAdminBadge ? <AdminBadge compact /> : <UsersThree size={21} weight="duotone" />}</button>{open && <AccountDialog beforeSignOut={beforeSignOut} onClose={() => setOpen(false)} />}</>;
}
