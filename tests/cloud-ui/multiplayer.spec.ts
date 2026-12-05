import { test, expect, type Page } from '@playwright/test';
import { createCloudService } from '../../packages/cloud/src/index';
import { createPgCloudStore } from '../cloud/helpers/pg-cloud-store';
import { calls, displayUsernames, ids, mockSupabase, usernames } from './harness';

async function login(page: Page, index: number, code?: string) {
  await page.goto(code ? `/?room=${code}` : '/');
  await page.getByLabel('Username').fill(usernames[index]);
  await page.getByLabel('Password', { exact: true }).fill('warga-bersama-2026');
  await page.getByRole('button', { name: 'Masuk & mulai main', exact: true }).click();
  await expect(page.getByTestId('nickname')).toHaveCount(0);
  await expect(page.getByTestId('account-name')).toHaveText(`Bermain sebagai ${displayUsernames[index]}`);
}

test('three accounts play through the real SQL store, recover a lost dice reply, and reopen the table', async ({ browser }) => {
  test.setTimeout(150_000);
  calls.length = 0;
  const backend = await createPgCloudStore();
  let randomTick = 0;
  const service = createCloudService(backend.store, { rng: () => randomTick++ % 2 ? .6 : .2 });
  const contexts = await Promise.all(ids.map(() => browser.newContext()));
  let dropDiceReply = true;
  try {
    for (const context of contexts) await mockSupabase(context, service.execute, { dropReply: (actor, command) => {
      const payload = command.payload as { action?: { type?: string } } | undefined;
      if (dropDiceReply && actor === ids[0] && command.event === 'game:action' && payload?.action?.type === 'roll') { dropDiceReply = false; return true; }
      return false;
    } });
    const pages = await Promise.all(contexts.map(context => context.newPage()));
    await pages[1].emulateMedia({ reducedMotion: 'reduce' });
    await login(pages[0], 0);
    await pages[0].getByRole('button', { name: 'Buat ruang privat', exact: true }).click();
    await expect(pages[0].getByTestId('room-code')).toBeVisible();
    const code = (await pages[0].getByTestId('room-code').textContent())!;
    for (const index of [1, 2]) {
      await login(pages[index], index, code);
      await pages[index].getByRole('button', { name: 'Gabung permainan', exact: true }).click();
      await expect(pages[index].getByTestId('room-code')).toHaveText(code);
    }
    const entries = calls.filter(call => call.path === '/functions/v1/game' && ['room:create', 'room:join'].includes(String(call.body.event)));
    expect(entries.map(call => call.body.payload?.name)).toEqual(displayUsernames);
    for (const page of pages) await expect(page.locator('.lobby-players .player-row')).toHaveCount(3);
    for (const page of pages) await expect(page.locator('.lobby-players .player-identity strong')).toContainText(displayUsernames);
    for (const page of pages) await page.getByRole('button', { name: 'Siap main', exact: true }).click();
    await expect(pages[0].getByRole('button', { name: 'Mulai permainan', exact: true })).toBeEnabled();
    await pages[0].getByRole('button', { name: 'Mulai permainan', exact: true }).click();
    for (const page of pages) await expect(page.getByTestId('turn-panel')).toBeVisible();
    const initialVersion = (await backend.store.loadRoom(code))!.game!.version;
    await pages[0].locator('[data-action="roll"]').click();
    await expect(pages[0].getByRole('alert')).toContainText('Server belum menjawab');
    await pages[0].getByRole('button', { name: 'Coba lagi', exact: true }).click();
    await expect(pages[0].getByTestId('dice-reveal')).toBeVisible();
    await expect(pages[0].getByTestId('dice-confirm')).toBeVisible();
    const replayed = calls.filter(call => call.path === '/functions/v1/game' && call.body.event === 'game:action');
    expect(replayed.length).toBeGreaterThanOrEqual(2);
    expect(replayed[0].body.requestId).toBe(replayed[1].body.requestId);
    expect((await backend.store.loadRoom(code))!.game!.version).toBe(initialVersion + 1);
    const dice = await pages[0].locator('.center-live .die').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')));
    await expect.poll(() => pages[1].locator('.center-live .die').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')))).toEqual(dice);
    await pages[0].reload();
    await expect(pages[0].getByTestId('room-code')).toHaveText(code);
    await expect(pages[0].getByTestId('dice-confirm')).toBeVisible();
    await pages[0].evaluate(id => {
      const pawn = document.querySelector(`.pawn-token[data-player-id="${id}"]`)!;
      const probe = document.createElement('output'); probe.id = 'pawn-motion-probe'; probe.hidden = true; document.body.append(probe);
      new MutationObserver(() => {
        const animation = pawn.getAnimations()[0];
        if (animation) probe.textContent = String((animation.effect as KeyframeEffect).getKeyframes().length);
      }).observe(pawn, { attributes: true, attributeFilter: ['data-position'] });
    }, ids[0]);
    await pages[0].getByTestId('dice-confirm').click();
    const position = (await backend.store.loadRoom(code))!.game!.players[0].position;
    await expect(pages[0].locator(`.pawn-token[data-player-id="${ids[0]}"]`)).toHaveAttribute('data-position', String(position));
    await expect(pages[0].locator('#pawn-motion-probe')).toHaveText('7');
    await expect(pages[1].locator(`.pawn-token[data-player-id="${ids[0]}"]`)).toHaveAttribute('data-position', String(position));
    expect(await pages[1].locator(`.pawn-token[data-player-id="${ids[0]}"]`).evaluate(node => node.getAnimations().length)).toBe(0);
    await pages[0].screenshot({ path: '.tmp/polished-game-desktop.png', fullPage: true });
    for (const index of [2, 1]) {
      await pages[index].getByRole('button', { name: 'Keluar ruang', exact: true }).click();
      const leaveDialog = pages[index].getByRole('dialog', { name: 'Keluar dan menyerah?' });
      await expect(leaveDialog).toContainText('Pemain lain tetap melanjutkan sampai ada pemenang.');
      await expect(leaveDialog).not.toContainText('Kepemilikan room berpindah');
      await pages[index].getByRole('button', { name: 'Ya, keluar', exact: true }).click();
      await expect(pages[index].getByTestId('account-name')).toHaveText(`Bermain sebagai ${displayUsernames[index]}`);
    }
    await expect(pages[0].getByTestId('victory-popup')).toBeVisible();
    await expect(pages[0].getByTestId('winner-name')).toHaveText(displayUsernames[0]);
    await pages[0].getByRole('button', { name: 'Lihat hasil pertandingan', exact: true }).click();
    await expect(pages[0].getByRole('heading', { name: 'Negara tetap juara 1.' })).toBeVisible();
    await pages[0].getByRole('button', { name: 'Buka meja lagi', exact: true }).click();
    await expect(pages[0].getByRole('heading', { name: 'Warga mulai kumpul.' })).toBeVisible();
    await pages[0].getByRole('button', { name: 'Keluar ruang', exact: true }).click();
    await pages[0].getByRole('button', { name: 'Ya, keluar', exact: true }).click();
    await expect(pages[0].getByTestId('account-name')).toHaveText(`Bermain sebagai ${displayUsernames[0]}`);
    for (const id of ids) expect(await backend.store.findRoom(id)).toBeNull();
  } finally { await Promise.all(contexts.map(context => context.close())); await backend.close(); }
});

test('host resignation transfers the live match, remaining players act, and the new host reopens the table', async ({ browser }) => {
  test.setTimeout(150_000);
  calls.length = 0;
  const backend = await createPgCloudStore();
  let randomTick = 0;
  const service = createCloudService(backend.store, { rng: () => randomTick++ % 2 ? .6 : .2 });
  const contexts = await Promise.all(ids.map(() => browser.newContext()));
  try {
    for (const context of contexts) await mockSupabase(context, service.execute);
    const pages = await Promise.all(contexts.map(context => context.newPage()));
    await pages[1].setViewportSize({ width: 390, height: 844 });
    await login(pages[0], 0);
    await pages[0].getByRole('button', { name: 'Buat ruang privat', exact: true }).click();
    await expect(pages[0].getByTestId('room-code')).toBeVisible();
    const code = (await pages[0].getByTestId('room-code').textContent())!;
    for (const index of [1, 2]) {
      await login(pages[index], index, code);
      await pages[index].getByRole('button', { name: 'Gabung permainan', exact: true }).click();
      await expect(pages[index].getByTestId('room-code')).toHaveText(code);
    }
    await pages[1].screenshot({ path: '.tmp/polished-lobby-phone.png', fullPage: true });
    for (const page of pages) await page.getByRole('button', { name: 'Siap main', exact: true }).click();
    await pages[0].locator('#first-player').selectOption(ids[1]);
    await pages[0].getByRole('button', { name: 'Mulai permainan', exact: true }).click();
    for (const page of pages) await expect(page.getByTestId('turn-panel')).toBeVisible();
    await pages[1].screenshot({ path: '.tmp/polished-game-phone.png', fullPage: true });

    await pages[0].getByRole('button', { name: 'Keluar ruang', exact: true }).click();
    const hostLeave = pages[0].getByRole('dialog', { name: 'Keluar dan menyerah?' });
    await expect(hostLeave).toContainText('Pemain lain tetap melanjutkan sampai ada pemenang.');
    await expect(hostLeave).toContainText('Kepemilikan room berpindah otomatis');
    await pages[0].getByRole('button', { name: 'Ya, keluar', exact: true }).click();
    await expect(pages[0].getByTestId('account-name')).toHaveText(`Bermain sebagai ${displayUsernames[0]}`);
    await expect(pages[0].getByRole('dialog', { name: 'Pertandingan tidak valid.' })).toHaveCount(0);
    for (const page of pages.slice(1)) {
      await expect(page.getByTestId('room-code')).toHaveText(code);
      await expect(page.getByRole('dialog', { name: 'Pertandingan tidak valid.' })).toHaveCount(0);
      await expect(page.getByTestId('turn-panel')).toBeVisible();
    }
    await expect.poll(async () => (await backend.store.loadRoom(code))!.hostId).toBe(ids[1]);
    const transferred = (await backend.store.loadRoom(code))!;
    expect(transferred).toMatchObject({ status: 'playing', hostId: ids[1] });
    expect(transferred.players.map(player => player.id)).toEqual([ids[1], ids[2]]);
    expect(transferred.game!.players.find(player => player.id === ids[0])).toMatchObject({ status: 'bankrupt', cash: 0 });
    await expect(pages[1].getByRole('button', { name: 'Akhiri meja', exact: true })).toBeVisible();
    await expect(pages[2].getByRole('button', { name: 'Akhiri meja', exact: true })).toHaveCount(0);
    await pages[2].screenshot({ path: '.tmp/host-continued-desktop.png', fullPage: true });
    await pages[1].screenshot({ path: '.tmp/host-continued-phone.png', fullPage: true });

    const beforeB = transferred.game!.version;
    const mobileControls = pages[1].getByTestId('mobile-controls');
    await mobileControls.locator('[data-quick-action="roll"]').click();
    await expect(pages[1].getByTestId('dice-confirm')).toBeVisible();
    await pages[1].getByTestId('dice-confirm').click();
    await expect(mobileControls.locator('[data-quick-action="decline_buy"]')).toBeVisible();
    await mobileControls.locator('[data-quick-action="decline_buy"]').click();
    await expect.poll(async () => (await backend.store.loadRoom(code))!.game!.decision.playerId).toBe(ids[2]);
    expect((await backend.store.loadRoom(code))!.game!.version).toBeGreaterThan(beforeB);

    const beforeC = (await backend.store.loadRoom(code))!.game!.version;
    await pages[2].locator('[data-action="roll"]').click();
    await expect(pages[2].getByTestId('dice-confirm')).toBeVisible();
    await pages[2].getByTestId('dice-confirm').click();
    await expect(pages[2].locator('[data-action="decline_buy"]')).toBeVisible();
    expect((await backend.store.loadRoom(code))!.game!.version).toBeGreaterThan(beforeC);
    await pages[2].getByRole('button', { name: 'Keluar ruang', exact: true }).click();
    const guestLeave = pages[2].getByRole('dialog', { name: 'Keluar dan menyerah?' });
    await expect(guestLeave).toContainText('Pemain lain tetap melanjutkan sampai ada pemenang.');
    await pages[2].getByRole('button', { name: 'Ya, keluar', exact: true }).click();
    await expect(pages[2].getByTestId('account-name')).toHaveText(`Bermain sebagai ${displayUsernames[2]}`);
    await expect(pages[2].getByRole('dialog', { name: 'Pertandingan tidak valid.' })).toHaveCount(0);

    await expect(pages[1].getByTestId('victory-popup')).toBeVisible();
    await expect(pages[1].getByTestId('winner-name')).toHaveText(displayUsernames[1]);
    await pages[1].getByRole('button', { name: 'Lihat hasil pertandingan', exact: true }).click();
    await expect(pages[1].getByRole('heading', { name: 'Negara tetap juara 1.' })).toBeVisible();
    expect((await backend.store.loadRoom(code))!).toMatchObject({ status: 'finished', hostId: ids[1], game: { winnerId: ids[1] } });
    await pages[1].getByRole('button', { name: 'Buka meja lagi', exact: true }).click();
    await expect(pages[1].getByRole('heading', { name: 'Warga mulai kumpul.' })).toBeVisible();
    expect((await backend.store.loadRoom(code))!).toMatchObject({ status: 'lobby', hostId: ids[1], players: [{ id: ids[1] }], game: null });
  } finally { await Promise.all(contexts.map(context => context.close())); await backend.close(); }
});

test('host logout transfers a lobby with a computer and the new host can start it', async ({ browser }) => {
  test.setTimeout(150_000);
  calls.length = 0;
  const backend = await createPgCloudStore();
  const service = createCloudService(backend.store, { rng: () => .3 });
  const contexts = await Promise.all(ids.slice(0, 2).map(() => browser.newContext()));
  try {
    for (const context of contexts) await mockSupabase(context, service.execute);
    const [host, guest] = await Promise.all(contexts.map(context => context.newPage()));
    await login(host, 0);
    await host.getByRole('button', { name: 'Buat ruang privat', exact: true }).click();
    const code = (await host.getByTestId('room-code').textContent())!;
    await login(guest, 1, code);
    await guest.getByRole('button', { name: 'Gabung permainan', exact: true }).click();
    await expect(guest.getByTestId('room-code')).toHaveText(code);
    await host.getByRole('button', { name: 'Tambah komputer', exact: true }).click();
    await expect(guest.locator('.lobby-players .computer-badge')).toHaveCount(1);

    await host.getByRole('button', { name: 'Akun warga', exact: true }).click();
    await host.getByRole('button', { name: 'Keluar akun', exact: true }).click();
    await expect(host.getByRole('heading', { name: 'Warga, silakan masuk.' })).toBeVisible();
    await expect.poll(async () => (await backend.store.loadRoom(code))!.hostId).toBe(ids[1]);
    await expect(guest.getByTestId('room-code')).toHaveText(code);
    await expect(guest.getByRole('dialog', { name: 'Pertandingan tidak valid.' })).toHaveCount(0);
    await expect(guest.getByRole('button', { name: 'Tambah komputer', exact: true })).toBeVisible();
    const lobby = (await backend.store.loadRoom(code))!;
    expect(lobby).toMatchObject({ status: 'lobby', hostId: ids[1], game: null });
    expect(lobby.players.map(player => ({ id: player.id, isBot: player.isBot === true }))).toEqual([
      { id: ids[1], isBot: false }, { id: lobby.players.find(player => player.isBot)!.id, isBot: true },
    ]);

    await guest.getByRole('button', { name: 'Siap main', exact: true }).click();
    await expect(guest.getByRole('button', { name: 'Mulai permainan', exact: true })).toBeEnabled();
    await guest.getByRole('button', { name: 'Mulai permainan', exact: true }).click();
    await expect(guest.getByTestId('turn-panel')).toBeVisible();
    expect((await backend.store.loadRoom(code))!).toMatchObject({ status: 'playing', hostId: ids[1] });
  } finally { await Promise.all(contexts.map(context => context.close())); await backend.close(); }
});

test('an expired host lease forfeits that seat and transfers the same live room without waiting 90 seconds', async ({ browser }) => {
  test.setTimeout(150_000);
  calls.length = 0;
  const backend = await createPgCloudStore();
  let now = Date.now();
  const service = createCloudService(backend.store, { now: () => now, rng: () => .3 });
  const contexts = await Promise.all(ids.map(() => browser.newContext()));
  try {
    for (const context of contexts) await mockSupabase(context, service.execute);
    const pages = await Promise.all(contexts.map(context => context.newPage()));
    await login(pages[0], 0);
    await pages[0].getByRole('button', { name: 'Buat ruang privat', exact: true }).click();
    const code = (await pages[0].getByTestId('room-code').textContent())!;
    for (const index of [1, 2]) {
      await login(pages[index], index, code);
      await pages[index].getByRole('button', { name: 'Gabung permainan', exact: true }).click();
      await expect(pages[index].getByTestId('room-code')).toHaveText(code);
    }
    for (const page of pages) await page.getByRole('button', { name: 'Siap main', exact: true }).click();
    await pages[0].locator('#first-player').selectOption(ids[1]);
    await pages[0].getByRole('button', { name: 'Mulai permainan', exact: true }).click();
    for (const page of pages) await expect(page.getByTestId('turn-panel')).toBeVisible();

    await contexts[0].close();
    now += 91_000;
    const handoff = await service.execute(ids[1], { event: 'room:heartbeat', requestId: 'browser-host-timeout', code });
    expect(handoff).toMatchObject({ ok: true, room: { code, status: 'playing', hostId: ids[1] } });
    expect(handoff.room?.game?.players.find(player => player.id === ids[0])).toMatchObject({ status: 'bankrupt', cash: 0 });

    await pages[1].reload();
    await expect(pages[1].getByTestId('room-code')).toHaveText(code);
    await expect(pages[1].getByRole('dialog', { name: 'Pertandingan tidak valid.' })).toHaveCount(0);
    await expect(pages[1].getByRole('button', { name: 'Akhiri meja', exact: true })).toBeVisible();
    await expect(pages[2].getByTestId('room-code')).toHaveText(code);
    await expect(pages[2].getByTestId('turn-panel')).toBeVisible();
  } finally { await Promise.all(contexts.map(context => context.close().catch(() => undefined))); await backend.close(); }
});
