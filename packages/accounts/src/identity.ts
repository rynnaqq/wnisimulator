const USERNAME = /^[a-z0-9_]{3,24}$/;
const INTERNAL_DOMAIN = 'accounts.wni.invalid';

export function normalizeUsername(value: string): string | null {
  if (value.length > 128) return null;
  const normalized = value.normalize('NFKC').trim().toLowerCase();
  return USERNAME.test(normalized) ? normalized : null;
}

/** Display casing is separate from the case-insensitive account lookup. */
export function displayUsername(value: string): string | null {
  return normalizeUsername(value) ? value.normalize('NFKC').trim() : null;
}

export function accountUsername(user: { email?: unknown; user_metadata?: unknown } | null | undefined): string | null {
  const canonical = typeof user?.email === 'string' ? usernameFromEmail(user.email) : null;
  if (!canonical) return null;
  const metadata = user?.user_metadata;
  if (metadata && typeof metadata === 'object' && !Array.isArray(metadata)) {
    const fields = metadata as Record<string, unknown>;
    for (const field of ['display_username', 'username']) {
      const value = fields[field];
      if (typeof value === 'string' && normalizeUsername(value) === canonical) return displayUsername(value);
    }
  }
  return canonical;
}

/** Internal Supabase identity; this address is never used to send email. */
export function usernameEmail(value: string): string {
  const username = normalizeUsername(value);
  if (!username) throw new Error('Username tidak valid.');
  return `${username}@${INTERNAL_DOMAIN}`;
}

export function usernameFromEmail(email: string | undefined): string | null {
  if (!email || !email.endsWith(`@${INTERNAL_DOMAIN}`)) return null;
  return normalizeUsername(email.slice(0, -INTERNAL_DOMAIN.length - 1));
}
