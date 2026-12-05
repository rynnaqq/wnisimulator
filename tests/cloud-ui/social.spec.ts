import { test, expect, type Page } from '@playwright/test';
import { createCloudService } from '../../packages/cloud/src/index';
import type { SocialCommand, SocialResponse, SocialState, SocialUser } from '../../packages/social/src/types';
import { createPgCloudStore } from '../cloud/helpers/pg-cloud-store';
import { calls, displayUsernames, ids, mockSupabase, usernames } from './harness';

const users: SocialUser[] = ids.map((id, index) => ({ id, username: displayUsernames[index] }));

function socialFixture() {
  const friends = new Map(ids.map(id => [id, new Set<string>()]));
  const requests: Array<{ from: string; to: string }> = [];
  const invites: Array<{ id: string; to: string; roomCode: string; from: string; expiresAt: number }> = [];
  const messages = new Map<string, SocialState['messages']>();
  const events: Array<{ actor: string; event: string; roomCode?: string }> = [];
  let serial = 0;
  let failNextChat = false;
  const user = (id: string) => users.find(value => value.id === id)!;
  const state = (actor: string, roomCode?: string): SocialState => ({
    friends: [...(friends.get(actor) ?? [])].map(user),
    incoming: requests.filter(value => value.to === actor).map(value => user(value.from)),
    outgoing: requests.filter(value => value.from === actor).map(value => user(value.to)),
    invites: invites.filter(value => value.to === actor).map(value => ({ id: value.id, roomCode: value.roomCode, from: user(value.from), expiresAt: value.expiresAt })),
    messages: roomCode ? [...(messages.get(roomCode) ?? [])] : [],
  });
  const execute = async (actor: string, command: SocialCommand): Promise<SocialResponse> => {
    const payload = command.payload ?? {};
    const roomCode = typeof payload.roomCode === 'string' ? payload.roomCode : undefined;
    events.push({ actor, event: command.event, roomCode });
    switch (command.event) {
      case 'friend_request': {
        const target = users.find(value => value.username === payload.username);
        if (!target || target.id === actor) return { ok: false, code: 'VALIDATION' };
        if (!requests.some(value => value.from === actor && value.to === target.id)) requests.push({ from: actor, to: target.id });
        break;
      }
      case 'friend_respond': {
        const friendId = String(payload.friendId ?? '');
        const index = requests.findIndex(value => value.from === friendId && value.to === actor);
        if (index < 0) return { ok: false, code: 'VALIDATION' };
        requests.splice(index, 1);
        if (payload.accept === true) {
          friends.get(actor)?.add(friendId);
          friends.get(friendId)?.add(actor);
        }
        break;
      }
      case 'friend_remove': {
        const friendId = String(payload.friendId ?? '');
        friends.get(actor)?.delete(friendId);
        friends.get(friendId)?.delete(actor);
        break;
      }
      case 'room_invite': {
        const friendId = String(payload.friendId ?? '');
        if (!roomCode || !friends.get(actor)?.has(friendId)) return { ok: false, code: 'VALIDATION' };
        invites.push({ id: `invite-${++serial}`, to: friendId, roomCode, from: actor, expiresAt: Date.now() + 60_000 });
        break;
      }
      case 'invite_dismiss': {
        const index = invites.findIndex(value => value.id === payload.inviteId && value.to === actor);
        if (index >= 0) invites.splice(index, 1);
        break;
      }
      case 'chat_send': {
        if (failNextChat) { failNextChat = false; return { ok: false, code: 'RETRYABLE' }; }
        const body = String(payload.body ?? '');
        if (!roomCode || !body || body.length > 500) return { ok: false, code: 'VALIDATION' };
        const history = messages.get(roomCode) ?? [];
        history.push({ id: `message-${++serial}`, sender: user(actor), body, createdAt: Date.now() });
        messages.set(roomCode, history);
        break;
      }
    }
    return { ok: true, state: state(actor, roomCode) };
  };
  return { execute, events, state, failChat: () => { failNextChat = true; } };
}

async function login(page: Page, index: number) {
  await page.goto('/');
  await page.getByLabel('Username').fill(usernames[index]);
  await page.getByLabel('Password', { exact: true }).fill('warga-bersama-2026');
  await page.getByRole('button', { name: 'Masuk & mulai main', exact: true }).click();
  await expect(page.getByTestId('account-name')).toHaveText(`Bermain sebagai ${displayUsernames[index]}`);
}

test('friends can accept a request, join a private room invitation, and use room-only chat safely', async ({ browser }) => {
  test.setTimeout(180_000);
  calls.length = 0;
  const backend = await createPgCloudStore();
  const game = createCloudService(backend.store, { rng: () => .2 });
  const social = socialFixture();
  const contexts = await Promise.all(ids.slice(0, 2).map(() => browser.newContext()));
  try {
    for (const context of contexts) await mockSupabase(context, game.execute, { social: social.execute });
    const [ayu, bima] = await Promise.all(contexts.map(context => context.newPage()));
    await bima.setViewportSize({ width: 360, height: 740 });
    await Promise.all([login(ayu, 0), login(bima, 1)]);

    await ayu.locator('.social-nav-button').click();
    await ayu.getByLabel('Username teman').fill(displayUsernames[1]);
    await ayu.getByRole('button', { name: 'Kirim permintaan pertemanan' }).click();
    await expect(ayu.locator('.social-status').filter({ hasText: 'Permintaan pertemanan dikirim' })).toBeVisible();

    await bima.locator('.social-nav-button').click();
    await expect(bima.getByRole('heading', { name: 'Permintaan masuk' })).toBeVisible();
    await bima.getByRole('button', { name: `Terima pertemanan ${displayUsernames[0]}` }).click();
    await expect(bima.locator('.social-section').filter({ has: bima.getByRole('heading', { name: 'Temanmu' }) })).toContainText(displayUsernames[0]);
    await expect.poll(() => social.state(ids[0]).friends.map(value => value.id)).toContain(ids[1]);

    await ayu.getByRole('button', { name: 'Meja bermain' }).click();
    await ayu.getByRole('button', { name: 'Buat ruang privat', exact: true }).click();
    const code = (await ayu.getByTestId('room-code').textContent())!;
    await ayu.locator('.social-nav-button').click();
    await expect(ayu.getByText(displayUsernames[1], { exact: true })).toBeVisible();
    await ayu.getByRole('button', { name: 'Undang', exact: true }).click();

    await expect(bima.getByRole('heading', { name: 'Undangan room' })).toBeVisible();
    await expect(bima.getByTestId('social-count')).toHaveText('1');
    await bima.getByTestId('social-panel').getByRole('button', { name: 'Gabung room', exact: true }).click();
    await bima.getByRole('button', { name: 'Meja bermain' }).click();
    await expect(bima.getByTestId('room-code')).toHaveText(code);
    await ayu.getByRole('button', { name: 'Meja bermain' }).click();
    const joinIndex = calls.findIndex(call => call.path === '/functions/v1/game' && call.body.event === 'room:join');
    const dismissIndex = social.events.findIndex(event => event.actor === ids[1] && event.event === 'invite_dismiss');
    expect(joinIndex).toBeGreaterThanOrEqual(0);
    expect(dismissIndex).toBeGreaterThanOrEqual(0);

    const unsafeLookingText = '<img src=x onerror="document.body.dataset.pwned=1"> halo';
    const chat = bima.getByTestId('room-chat');
    await chat.getByLabel('Tulis pesan').fill(unsafeLookingText);
    await chat.getByRole('button', { name: 'Kirim pesan' }).click();
    await expect(chat.getByText(unsafeLookingText, { exact: true })).toBeVisible();
    await expect(ayu.getByTestId('room-chat').getByText(unsafeLookingText, { exact: true })).toBeVisible();
    expect(await bima.locator('img[src="x"]').count()).toBe(0);
    expect(await bima.evaluate(() => document.body.dataset.pwned)).toBeUndefined();

    social.failChat();
    await chat.getByLabel('Tulis pesan').fill('Draf ini jangan hilang');
    await chat.getByRole('button', { name: 'Kirim pesan' }).click();
    await expect(chat.getByLabel('Tulis pesan')).toHaveValue('Draf ini jangan hilang');
    await expect(chat.getByRole('status')).toContainText('sedang sibuk');
    expect(await bima.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await bima.getByRole('button', { name: 'Keluar ruang', exact: true }).click();
    await bima.getByRole('button', { name: 'Ya, keluar', exact: true }).click();
    await expect(bima.getByTestId('room-chat')).toHaveCount(0);
    await expect(bima.getByTestId('account-name')).toHaveText(`Bermain sebagai ${displayUsernames[1]}`);
    await bima.getByRole('button', { name: 'Buat ruang', exact: true }).click();
    await bima.getByRole('button', { name: 'Buat ruang privat', exact: true }).click();
    await expect(bima.getByTestId('room-code')).not.toHaveText(code);
    await expect(bima.getByTestId('room-chat')).not.toContainText(unsafeLookingText);
    await expect(bima.getByTestId('room-chat').getByLabel('Tulis pesan')).toHaveValue('');
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await backend.close();
  }
});
