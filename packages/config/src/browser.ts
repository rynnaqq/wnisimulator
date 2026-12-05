export interface BackendConfig {
  mode: 'supabase' | 'socket';
  configured: boolean;
  url: string;
  key: string;
  issue: string;
}

export function resolveBackendConfig(env: Record<string, string | undefined>): BackendConfig {
  const mode = env.VITE_GAME_BACKEND || 'supabase';
  const empty: BackendConfig = { mode: 'supabase', configured: false, url: '', key: '', issue: '' };
  if (mode === 'socket') return { ...empty, mode, configured: true };
  if (mode !== 'supabase') return { ...empty, issue: 'Pilihan backend tidak dikenali. Gunakan supabase atau socket.' };
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() || '';
  const address = env.VITE_SUPABASE_URL?.trim() || '';
  if (!key || !address) return { ...empty, issue: 'Supabase belum dikonfigurasi. Isi VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY.' };
  let url: URL;
  try { url = new URL(address); } catch { return { ...empty, issue: 'URL Supabase tidak valid.' }; }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) {
    return { ...empty, issue: 'URL Supabase harus menggunakan HTTPS atau localhost.' };
  }
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') return { ...empty, issue: 'Gunakan Project URL Supabase tanpa path atau kredensial.' };
  let publicKey = key.startsWith('sb_publishable_');
  if (!publicKey && key.split('.').length === 3) {
    try {
      const payload = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      publicKey = payload.role === 'anon';
    } catch { /* Invalid legacy keys are rejected. */ }
  }
  if (!publicKey) return { ...empty, issue: 'Gunakan publishable key. Secret key dan service-role key tidak boleh dipakai di browser.' };
  return { ...empty, configured: true, url: url.origin, key };
}

/** Only a room invitation may survive an email callback. No arbitrary next URL. */
export function authRedirectUrl(location: string, kind: 'welcome' | 'recovery'): string {
  const current = new URL(location);
  const redirect = new URL('/', current.origin);
  const code = current.searchParams.get('room')?.toUpperCase();
  if (code && /^[A-HJ-NP-Z2-9]{6}$/.test(code)) redirect.searchParams.set('room', code);
  redirect.searchParams.set('auth', kind);
  return redirect.toString();
}

