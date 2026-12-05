import { test, expect } from '@playwright/test';
import { calls, displayUsernames, emails, makeLegacyAccount, mockSupabase, rejectNextUserUpdate, resetMockAccounts, TEST_URL, token, usernames } from './harness';

test.beforeEach(async ({ context }) => {
  calls.length = 0;
  resetMockAccounts();
  await mockSupabase(context);
});

test('registration preserves username casing, signs in case-insensitively, and skips the nickname field', async ({ page }) => {
  await page.goto('/?room=ABC234');
  await expect(page.getByRole('heading', { name: 'Warga, silakan masuk.' })).toBeVisible();
  await expect(page.getByLabel(/email/i)).toHaveCount(0);
  await page.getByRole('button', { name: 'Buat akun', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Pertanyaan pemulihan' })).toHaveCount(0);
  await expect(page.locator('.auth-form input')).toHaveCount(2);
  await page.getByLabel('Username').fill('  Warga_Baru  ');
  await page.getByLabel('Password', { exact: true }).fill('password-baru-2026');
  await expect(page.locator('#new-password')).toHaveAttribute('autocomplete', 'new-password');
  await page.getByRole('button', { name: 'Daftar akun', exact: true }).click();
  await expect(page.getByTestId('nickname')).toHaveCount(0);
  await expect(page.getByTestId('account-name')).toHaveText('Bermain sebagai Warga_Baru');

  const registration = calls.find(call => call.path === '/functions/v1/accounts')!;
  expect(registration.body).toEqual({ action: 'register', username: 'Warga_Baru', password: 'password-baru-2026' });
  const login = calls.find(call => call.path === '/auth/v1/token')!;
  expect(login.body).toMatchObject({ email: 'warga_baru@accounts.wni.invalid', password: 'password-baru-2026' });
  expect(calls.some(call => ['/auth/v1/signup', '/auth/v1/recover'].includes(call.path))).toBe(false);
});

test('account pages expose no password recovery and existing accounts keep their password', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: /lupa password|atur ulang password/i })).toHaveCount(0);
  await page.getByRole('button', { name: 'Buat akun', exact: true }).click();
  await expect(page.getByLabel('Nama lengkap untuk pemulihan')).toHaveCount(0);
  await expect(page.getByLabel('Hewan favorit')).toHaveCount(0);
  await expect(page.getByLabel('Kota tempat tinggal')).toHaveCount(0);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.getByLabel('Username').fill(usernames[0]);
  await page.getByLabel('Password', { exact: true }).fill('warga-bersama-2026');
  await page.getByRole('button', { name: 'Masuk & mulai main', exact: true }).click();
  await expect(page.getByTestId('nickname')).toHaveCount(0);
  await expect(page.getByTestId('account-name')).toHaveText(`Bermain sebagai ${displayUsernames[0]}`);
  expect(calls.some(call => ['/auth/v1/recover', '/auth/v1/user'].includes(call.path) && Boolean(call.body.password))).toBe(false);
});

test('failed credentials show an accessible error and successful username login can sign out locally', async ({ page }) => {
  await page.goto('/');
  const invalidTokenStatus = await page.evaluate(async ({ endpoint, bearer }) => {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
      body: JSON.stringify({ event: 'room:resume', requestId: 'invalid-session-check' }),
    });
    return response.status;
  }, { endpoint: `${TEST_URL}/functions/v1/game`, bearer: token(0, 'ffffffff-ffff-4fff-8fff-ffffffffffff') });
  expect(invalidTokenStatus).toBe(401);
  await page.getByLabel('Username').fill('  AYU_62 ');
  await page.getByLabel('Password', { exact: true }).fill('wrong-password');
  await page.getByRole('button', { name: 'Masuk & mulai main', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Username atau password belum cocok');
  await page.getByLabel('Password', { exact: true }).fill('warga-bersama-2026');
  await page.getByRole('button', { name: 'Masuk & mulai main', exact: true }).click();
  await expect(page.getByTestId('nickname')).toHaveCount(0);
  await expect(page.getByTestId('account-name')).toHaveText(`Bermain sebagai ${displayUsernames[0]}`);
  expect(calls.filter(call => call.path === '/auth/v1/token').at(-1)?.body.email).toBe(emails[0]);
  await page.getByRole('button', { name: 'Akun warga', exact: true }).click();
  await expect(page.getByText(displayUsernames[0], { exact: true })).toBeVisible();
  await expect(page.getByText(emails[0], { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Keluar akun', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Warga, silakan masuk.' })).toBeVisible();
  expect(calls.find(call => call.path === '/auth/v1/logout')?.url).toContain('scope=local');
});

test('first login upgrades a legacy display name once and preserves it on later mixed-case login', async ({ page }) => {
  makeLegacyAccount(usernames[0]);
  await page.goto('/');
  await page.getByLabel('Username').fill('AyU_62');
  await page.getByLabel('Password', { exact: true }).fill('warga-bersama-2026');
  await page.getByRole('button', { name: 'Masuk & mulai main', exact: true }).click();
  await expect(page.getByTestId('account-name')).toHaveText('Bermain sebagai AyU_62');
  expect(calls.find(call => call.path === '/auth/v1/user' && call.body.data)?.body).toMatchObject({ data: { display_username: 'AyU_62' } });
  expect(calls.some(call => call.path === '/auth/v1/token' && call.url.includes('grant_type=refresh_token'))).toBe(true);

  await page.getByRole('button', { name: 'Akun warga', exact: true }).click();
  await page.getByRole('button', { name: 'Keluar akun', exact: true }).click();
  await page.getByLabel('Username').fill('aYU_62');
  await page.getByLabel('Password', { exact: true }).fill('warga-bersama-2026');
  await page.getByRole('button', { name: 'Masuk & mulai main', exact: true }).click();
  await expect(page.getByTestId('account-name')).toHaveText('Bermain sebagai AyU_62');
  expect(calls.filter(call => call.path === '/auth/v1/user' && call.body.data)).toHaveLength(1);

});

test('failed optional legacy display-name update does not fail password login', async ({ page }) => {
  makeLegacyAccount(usernames[0]);
  rejectNextUserUpdate();
  await page.goto('/');
  await page.getByLabel('Username').fill('AYU_62');
  await page.getByLabel('Password', { exact: true }).fill('warga-bersama-2026');
  await page.getByRole('button', { name: 'Masuk & mulai main', exact: true }).click();
  await expect(page.getByTestId('account-name')).toHaveText('Bermain sebagai ayu_62');
});

test('registration accepts a 24-character username', async ({ page }) => {
  const username = 'Warga_Panjang_1234567890';
  expect(username).toHaveLength(24);
  await page.goto('/');
  await page.getByRole('button', { name: 'Buat akun', exact: true }).click();
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill('password-baru-2026');
  await page.getByRole('button', { name: 'Daftar akun', exact: true }).click();
  await expect(page.getByTestId('account-name')).toHaveText(`Bermain sebagai ${username}`);
  expect(calls.find(call => call.path === '/functions/v1/accounts')?.body.username).toBe(username);
});

test('legacy email recovery state never opens a recovery UI or consumes the callback hash', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('wni-password-recovery', 'true'));
  await page.goto(`/?auth=recovery#access_token=${token()}&refresh_token=test-refresh&expires_in=3600&token_type=bearer&type=recovery`);
  await expect(page.getByRole('heading', { name: 'Warga, silakan masuk.' })).toBeVisible();
  await expect(page.getByText(/Password baru, semangat baru/i)).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('wni-password-recovery'))).toBeNull();
  expect(page.url()).toContain('access_token=');
});

test('phone login and public rules remain readable and keyboard accessible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Warga, silakan masuk.' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.locator('#current-password')).toHaveAttribute('autocomplete', 'current-password');
  await expect(page.getByLabel('Username')).toHaveAttribute('autocomplete', 'username');
  await page.screenshot({ path: '.tmp/cloud-login-phone.png', fullPage: true });

  await page.getByRole('button', { name: 'Buat akun', exact: true }).click();
  await expect(page.locator('.auth-form input')).toHaveCount(2);
  await expect(page.locator('#new-password')).toHaveAttribute('autocomplete', 'new-password');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: '.tmp/cloud-signup-phone.png', fullPage: true });

  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page.getByRole('button', { name: /lupa password/i })).toHaveCount(0);
  await page.getByRole('button', { name: 'Cara main', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Kembali ke halaman masuk', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Kembali ke halaman masuk', exact: true }).click();
});
