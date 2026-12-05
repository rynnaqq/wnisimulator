import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import type { CloudCommand } from '../../packages/cloud/src/types';
import type { RoomView, ServerResponse } from '../../packages/protocol/src/index';
import type { RoomInvite, SocialCommand, SocialResponse, SocialState } from '../../packages/social/src/types';
import { calls, displayUsernames, ids, mockSupabase, resetMockAccounts, usernames } from './harness';

const password = 'warga-bersama-2026';
const recipientIndex = 1;

function socialFixture() {
  let invites: RoomInvite[] = [];
  let stateRequests = 0;
  let dismissAttempts = 0;
  let failNextDismiss = false;
  const timeline: string[] = [];
  const snapshot = (): SocialState => ({
    friends: [{ id: ids[0], username: displayUsernames[0] }],
    incoming: [],
    outgoing: [],
    invites: invites.map(invite => ({ ...invite, from: { ...invite.from } })),
    messages: [],
  });
  const execute = async (_actor: string, command: SocialCommand): Promise<SocialResponse> => {
    timeline.push(`social:${command.event}`);
    if (command.event === 'state') stateRequests += 1;
    if (command.event === 'invite_dismiss') {
      dismissAttempts += 1;
      if (failNextDismiss) {
        failNextDismiss = false;
        return { ok: false, code: 'RETRYABLE', error: 'Pembersihan undangan sedang sibuk.' };
      }
      invites = invites.filter(invite => invite.id !== command.payload?.inviteId);
    }
    return { ok: true, state: snapshot() };
  };
  return {
    execute,
    timeline,
    snapshot,
    add(id: string, options: { roomCode?: string; expiresAt?: number } = {}) {
      invites.push({
        id,
        roomCode: options.roomCode ?? 'R4KYAT',
        from: { id: ids[0], username: displayUsernames[0] },
        expiresAt: options.expiresAt ?? Date.now() + 60_000,
      });
    },
    revoke(id: string) { invites = invites.filter(invite => invite.id !== id); },
    failDismissOnce() { failNextDismiss = true; },
    get stateRequests() { return stateRequests; },
    get dismissAttempts() { return dismissAttempts; },
  };
}

function cloudFixture(timeline: string[]) {
  let failedJoinsRemaining = 0;
  let joinAttempts = 0;
  let joinedRoom: RoomView | null = null;
  const joins: CloudCommand[] = [];
  const execute = async (actor: string, command: CloudCommand): Promise<ServerResponse> => {
    timeline.push(`game:${command.event}`);
    if (command.event === 'room:join') {
      joinAttempts += 1;
      joins.push(command);
      if (failedJoinsRemaining > 0) {
        failedJoinsRemaining -= 1;
        return { ok: false, code: 'VALIDATION', error: 'Room belum dapat dimasuki.' };
      }
      const code = command.code ?? 'R4KYAT';
      joinedRoom = {
        code,
        hostId: ids[0],
        status: 'lobby',
        players: [
          { id: ids[0], name: displayUsernames[0], character: 1, ready: false, connected: true },
          { id: actor, name: String((command.payload as { name?: unknown } | undefined)?.name ?? ''), character: 0, ready: false, connected: true },
        ],
        myPlayerId: actor,
        game: null,
        revision: 1,
      };
      return { ok: true, room: joinedRoom };
    }
    if (command.event === 'room:heartbeat' || command.event === 'room:resume') {
      return joinedRoom ? { ok: true, room: joinedRoom } : { ok: true };
    }
    return { ok: true, ...(joinedRoom ? { room: joinedRoom } : {}) };
  };
  return {
    execute,
    joins,
    failJoins(count: number) { failedJoinsRemaining = count; },
    get joinAttempts() { return joinAttempts; },
  };
}

async function setup(context: BrowserContext, page: Page, width = 1366, height = 768) {
  calls.length = 0;
  resetMockAccounts();
  const social = socialFixture();
  const cloud = cloudFixture(social.timeline);
  await mockSupabase(context, cloud.execute, { social: social.execute });
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await page.getByLabel('Username', { exact: true }).fill(usernames[recipientIndex]);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Masuk & mulai main', exact: true }).click();
  await expect(page.getByTestId('account-name')).toHaveText(`Bermain sebagai ${displayUsernames[recipientIndex]}`);
  await expect.poll(() => social.stateRequests).toBeGreaterThan(0);
  return { social, cloud };
}

async function refreshSocial(page: Page, social: ReturnType<typeof socialFixture>) {
  const previous = social.stateRequests;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => social.stateRequests).toBeGreaterThan(previous);
}

async function expectNotificationFits(page: Page) {
  const notification = page.getByTestId('room-invite-notification');
  await expect(notification).toBeVisible();
  await expect(notification).toHaveAttribute('popover', 'manual');
  const placement = await notification.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return {
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
  expect(placement.left).toBeGreaterThanOrEqual(0);
  expect(placement.top).toBeGreaterThanOrEqual(0);
  expect(placement.right).toBeLessThanOrEqual(placement.viewportWidth);
  expect(placement.bottom).toBeLessThanOrEqual(placement.viewportHeight);
  expect(placement.horizontalOverflow).toBe(false);
}

for (const arrival of [
  { width: 1366, height: 768, tab: 'Cara main' },
  { width: 360, height: 740, tab: 'Kartu kehidupan' },
]) {
  test(`an invitation arrives at ${arrival.width}px on ${arrival.tab} without opening Friends`, async ({ context, page }) => {
    const { social } = await setup(context, page, arrival.width, arrival.height);
    await page.getByRole('button', { name: arrival.tab, exact: true }).click();
    const focusedSearch = arrival.tab === 'Kartu kehidupan' ? page.getByRole('searchbox', { name: 'Cari kartu' }) : null;
    if (focusedSearch) {
      await focusedSearch.focus();
      await expect(focusedSearch).toBeFocused();
    }
    social.add(`arrival-${arrival.width}`);
    await refreshSocial(page, social);

    const notification = page.getByTestId('room-invite-notification');
    await expectNotificationFits(page);
    await expect(notification).toContainText(displayUsernames[0]);
    await expect(notification).toContainText('R4KYAT');
    await expect(notification.getByRole('button', { name: 'Gabung room', exact: true })).toBeVisible();
    await expect(notification.getByRole('button', { name: 'Tolak', exact: true })).toBeVisible();
    await expect(notification.getByRole('button', { name: 'Tutup notifikasi undangan', exact: true })).toBeVisible();
    await expect(page.getByTestId('social-panel')).toHaveCount(0);
    if (focusedSearch) await expect(focusedSearch).toBeFocused();
    await page.screenshot({ path: `.tmp/invite-notification-${arrival.width}.png` });
  });
}

test('the fixed-position fallback remains actionable when the Popover API is unavailable', async ({ context, page }) => {
  await context.addInitScript(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
  });
  const { social } = await setup(context, page);
  social.add('fallback-close');
  await refreshSocial(page, social);

  const notification = page.getByTestId('room-invite-notification');
  await expect(notification).toBeVisible();
  await expect(notification).not.toHaveAttribute('popover', 'manual');
  await expect(notification.getByRole('button', { name: 'Gabung room', exact: true })).toBeVisible();
  await expect(notification.getByRole('button', { name: 'Tolak', exact: true })).toBeVisible();
  await notification.getByRole('button', { name: 'Tutup notifikasi undangan', exact: true }).click();
  await expect(notification).toHaveCount(0);
  expect(social.dismissAttempts).toBe(0);
  expect(social.snapshot().invites).toHaveLength(1);
});

test('closing is local, remains deduplicated after polling and reload, and keeps the Friends invitation', async ({ context, page }) => {
  const { social } = await setup(context, page);
  social.add('close-me');
  await refreshSocial(page, social);
  const notification = page.getByTestId('room-invite-notification');
  await notification.getByRole('button', { name: 'Tutup notifikasi undangan', exact: true }).click();
  await expect(notification).toHaveCount(0);

  await refreshSocial(page, social);
  await expect(notification).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('account-name')).toHaveText(`Bermain sebagai ${displayUsernames[recipientIndex]}`);
  await expect.poll(() => social.stateRequests).toBeGreaterThan(2);
  await expect(notification).toHaveCount(0);
  expect(social.dismissAttempts).toBe(0);
  expect(social.snapshot().invites).toHaveLength(1);

  await page.locator('.social-nav-button').click();
  const panel = page.getByTestId('social-panel');
  await expect(panel.getByRole('heading', { name: 'Undangan room' })).toBeVisible();
  await expect(panel).toContainText(displayUsernames[0]);
  await expect(panel).toContainText('R4KYAT');
  await expect(page.getByTestId('social-count')).toHaveText('1');
});

test('a successful join survives failed invite cleanup and orders join before dismissal', async ({ context, page }) => {
  const { social, cloud } = await setup(context, page);
  social.add('cleanup-fails');
  social.failDismissOnce();
  await refreshSocial(page, social);
  const notification = page.getByTestId('room-invite-notification');
  await notification.getByRole('button', { name: 'Gabung room', exact: true }).click();

  await expect(notification).toHaveCount(0);
  await page.getByRole('button', { name: 'Meja bermain', exact: true }).click();
  await expect(page.getByTestId('room-code')).toHaveText('R4KYAT');
  expect(cloud.joinAttempts).toBe(1);
  expect((cloud.joins[0].payload as { name: string }).name).toBe(displayUsernames[recipientIndex]);
  expect(social.dismissAttempts).toBe(1);
  expect(social.snapshot().invites).toHaveLength(1);
  expect(social.timeline.indexOf('game:room:join')).toBeLessThan(social.timeline.indexOf('social:invite_dismiss'));
});

test('a failed join keeps the notification and permits a clean retry before dismissal', async ({ context, page }) => {
  const { social, cloud } = await setup(context, page);
  cloud.failJoins(1);
  social.add('retry-join');
  await refreshSocial(page, social);
  const notification = page.getByTestId('room-invite-notification');
  const join = notification.getByRole('button', { name: 'Gabung room', exact: true });

  await join.click();
  await expect.poll(() => cloud.joinAttempts).toBe(1);
  await expect(notification).toBeVisible();
  await expect(join).toBeEnabled();
  expect(social.dismissAttempts).toBe(0);

  await join.click();
  await expect.poll(() => cloud.joinAttempts).toBe(2);
  await expect(notification).toHaveCount(0);
  await page.getByRole('button', { name: 'Meja bermain', exact: true }).click();
  await expect(page.getByTestId('room-code')).toHaveText('R4KYAT');
  expect(social.dismissAttempts).toBe(1);
});

test('expired and revoked invitations disappear without visiting Friends', async ({ context, page }) => {
  const { social } = await setup(context, page);
  social.add('expires', { expiresAt: Date.now() + 2_000 });
  await refreshSocial(page, social);
  const notification = page.getByTestId('room-invite-notification');
  await expect(notification).toBeVisible();
  await expect(notification).toHaveCount(0, { timeout: 5_000 });

  social.add('revoked');
  await refreshSocial(page, social);
  await expect(notification).toBeVisible();
  social.revoke('revoked');
  await refreshSocial(page, social);
  await expect(notification).toHaveCount(0);
});

test('an invitation is deferred until the settings dialog closes', async ({ context, page }) => {
  const { social } = await setup(context, page);
  await page.getByRole('button', { name: 'Pengaturan', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Pengaturan', exact: true });
  await expect(dialog).toBeVisible();

  social.add('deferred');
  await refreshSocial(page, social);
  await expect(page.getByTestId('room-invite-notification')).not.toBeVisible();
  await dialog.getByRole('button', { name: 'Simpan kenyamanan', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('room-invite-notification')).toBeVisible();
});

test('declining from the notification dismisses the invitation through the social service', async ({ context, page }) => {
  const { social } = await setup(context, page);
  social.add('decline-me');
  await refreshSocial(page, social);
  const notification = page.getByTestId('room-invite-notification');
  await notification.getByRole('button', { name: 'Tolak', exact: true }).click();

  await expect(notification).toHaveCount(0);
  expect(social.dismissAttempts).toBe(1);
  expect(social.snapshot().invites).toHaveLength(0);
  await expect(page.getByTestId('social-count')).toHaveCount(0);
});
