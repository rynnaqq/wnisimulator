import { describe, expect, it } from 'vitest';
import { accountUsername, displayUsername, normalizeUsername, usernameEmail, usernameFromEmail } from '../../packages/accounts/src/identity.ts';
import { addressDigest } from '../../packages/accounts/src/security.ts';

describe('username identities and account request privacy', () => {
  it('normalizes usernames deterministically without accepting email or ambiguous punctuation', () => {
    expect(normalizeUsername('  WaRgA_62 ')).toBe('warga_62');
    expect(usernameEmail(' WaRgA_62 ')).toBe('warga_62@accounts.wni.invalid');
    expect(usernameFromEmail('warga_62@accounts.wni.invalid')).toBe('warga_62');
    for (const value of ['ab', 'a'.repeat(25), 'first.last', 'name@example.com', '../root', 'a b c']) expect(normalizeUsername(value)).toBeNull();
    expect(usernameFromEmail('someone@example.com')).toBeNull();
    expect(() => usernameEmail('bad@email.test')).toThrow();
  });

  it('keeps display capitalization while resolving one case-insensitive account identity', () => {
    expect(displayUsername('  BuDi_62 ')).toBe('BuDi_62');
    expect(displayUsername('A'.repeat(24))).toBe('A'.repeat(24));
    expect(displayUsername('not a username')).toBeNull();
    expect(accountUsername({ email: 'budi_62@accounts.wni.invalid', user_metadata: { username: 'budi_62', display_username: 'BuDi_62' } })).toBe('BuDi_62');
    expect(accountUsername({ email: 'budi_62@accounts.wni.invalid', user_metadata: { username: 'budi_62' } })).toBe('budi_62');
    expect(accountUsername({ email: 'budi_62@accounts.wni.invalid', user_metadata: { display_username: 'Someone_Else', username: 'Also_Wrong' } })).toBe('budi_62');
    expect(accountUsername({ email: 'budi_62@accounts.wni.invalid', user_metadata: { display_username: [] } })).toBe('budi_62');
    expect(accountUsername({ email: 'not-an-account@example.com', user_metadata: { username: 'BuDi_62' } })).toBeNull();
  });

  it('uses a bounded one-way address digest for registration rate buckets', async () => {
    const first = await addressDigest('192.0.2.1');
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(await addressDigest('192.0.2.1')).toBe(first);
    expect(await addressDigest('192.0.2.2')).not.toBe(first);
    expect(await addressDigest(`192.0.2.1${'x'.repeat(200)}`)).toBe(await addressDigest(`192.0.2.1${'x'.repeat(119)}`));
  });
});
