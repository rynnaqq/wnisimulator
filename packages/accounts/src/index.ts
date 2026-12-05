import { displayUsername, normalizeUsername, usernameEmail } from './identity.ts';
import { addressDigest } from './security.ts';
import { AccountAdminError, type AccountAdmin, type AccountCommand, type AccountResponse, type AccountStore } from './types.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const WINDOW_SECONDS = 15 * 60;

function failure(code: Exclude<AccountResponse, { ok: true }>['code'], error: string, retryAfterSeconds?: number): AccountResponse {
  return { ok: false, code, error, ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }) };
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parse(value: unknown): AccountCommand | null {
  if (!object(value) || value.action !== 'register' ||
    typeof value.username !== 'string' || typeof value.password !== 'string' ||
    value.password.length < 8 || value.password.length > 128) return null;
  const username = normalizeUsername(value.username);
  if (!username) return null;
  return { action: 'register', username, displayUsername: displayUsername(value.username)!, password: value.password };
}

export function createAccountService(store: AccountStore, admin: AccountAdmin) {
  async function execute(input: unknown, clientAddress: string): Promise<AccountResponse> {
    const command = parse(input);
    if (!command) return failure('VALIDATION', 'Isi username 3–24 huruf, angka, atau garis bawah dan password 8–128 karakter.');
    try {
      const ip = await addressDigest(clientAddress);
      // Bound allocations and expensive work even if proxy IP headers can be
      // spoofed. Denied requests cannot allocate unlimited new IP/user buckets.
      const globalLimit = await store.rateLimit('register:global', 100, 3600);
      if (!globalLimit.allowed) return failure('RATE_LIMITED', 'Layanan akun menerima terlalu banyak percobaan. Coba lagi setelah jeda.', globalLimit.retryAfterSeconds);
      const ipLimit = await store.rateLimit(`register:ip:${ip}`, 5, WINDOW_SECONDS);
      if (!ipLimit.allowed) return failure('RATE_LIMITED', 'Terlalu banyak percobaan. Coba lagi setelah jeda yang ditampilkan.', ipLimit.retryAfterSeconds);
      const userLimit = await store.rateLimit(`register:user:${command.username}`, 3, WINDOW_SECONDS);
      if (!userLimit.allowed) return failure('RATE_LIMITED', 'Terlalu banyak percobaan. Tunggu 15 menit sebelum mencoba lagi.', userLimit.retryAfterSeconds);

      if (await store.getProfile(command.username)) {
        return failure('USERNAME_TAKEN', 'Username ini sudah dipakai. Pilih username lain.');
      }

      const email = usernameEmail(command.username);
      let created = false;
      let user: { id: string };
      try {
        user = await admin.createUser(email, command.password, command.displayUsername);
        created = true;
      } catch (error) {
        if (!(error instanceof AccountAdminError) || error.kind !== 'DUPLICATE') throw error;
        // A lost create reply or failed compensation may leave an Auth identity
        // without its profile. The original password is the only proof allowed
        // to bind that orphaned identity to its canonical username.
        const verified = await admin.verifyPassword(email, command.password);
        if (!verified) throw error;
        user = verified;
      }

      if (!UUID.test(user.id)) throw new Error('Invalid managed user identifier');
      try {
        const saved = await store.saveProfile({ username: command.username, userId: user.id });
        if (!saved) throw new Error('Account profile was not saved');
      } catch {
        // Never report registration success without its required private
        // identity marker. Deletion also cascades a profile whose reply was lost.
        if (created) await admin.deleteUser(user.id);
        throw new Error('Account registration failed');
      }
      return { ok: true };
    } catch (error) {
      if (error instanceof AccountAdminError) {
        if (error.kind === 'DUPLICATE') return failure('USERNAME_TAKEN', 'Username ini sudah dipakai. Pilih username lain.');
        if (error.kind === 'PASSWORD') return failure('VALIDATION', 'Password belum dapat digunakan. Pilih password lain dengan minimal 8 karakter.');
      }
      return failure('RETRYABLE', 'Layanan akun sedang sibuk. Coba lagi sebentar.');
    }
  }
  return { execute };
}
