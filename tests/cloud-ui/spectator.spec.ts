import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { createGame, getSpectatorGameView } from '../../packages/game/src/index';
import type { GameState } from '../../packages/game/src/types';
import type { CloudCommand } from '../../packages/cloud/src/types';
import type { RoomView } from '../../packages/protocol/src/index';
import type { SocialCommand, SocialResponse, SocialState, SpectatorView } from '../../packages/social/src/types';
import { calls, displayUsernames, ids, mockSupabase, usernames } from './harness';

const opponentId = '40000000-0000-4000-8000-000000000004';
const botId = '50000000-0000-4000-8000-000000000005';
const matchIds = ['spectator-match-bima', 'spectator-match-citra'] as const;

type Friend = SocialState['friends'][number] & { playing?: boolean };
function makeGame(friendId: string, friendName: string, matchId: string, opponentName: string) {
  const game = createGame([
    { id: friendId, name: friendName, character: 1 },
    { id: opponentId, name: opponentName, character: 3 },
  ], () => .3);
  game.matchId = matchId;
  game.players[0].hand = ['main-dukun'];
  game.log.push({ id: 99, turn: 1, kind: 'info', text: `${friendName} sedang memimpin meja.` });
  return game;
}

function spectatorFixture() {
  const games = new Map<string, GameState>([
    [matchIds[0], makeGame(ids[1], displayUsernames[1], matchIds[0], 'Dedi_Tetangga')],
    [matchIds[1], makeGame(ids[2], displayUsernames[2], matchIds[1], 'Eka_Tetangga')],
  ]);
  const activeMatch = new Map<string, string | null>([
    [ids[1], matchIds[0]],
    [ids[2], null],
  ]);
  const friends: Friend[] = [
    { id: ids[1], username: displayUsernames[1], playing: true },
    { id: ids[2], username: displayUsernames[2], playing: false },
  ];
  const socialEvents: Array<{ event: string; payload: Record<string, unknown> }> = [];
  const gameEvents: string[] = [];
  const pending: Array<{ resolve: (response: SocialResponse) => void }> = [];
  let revision = 20;
  let failure: SocialResponse | null = null;
  let persistentFailure: SocialResponse | null = null;
  let delayNext = false;
  let ownRoom: RoomView | null = null;

  const state = (): SocialState => ({
    friends: structuredClone(friends) as SocialState['friends'],
    incoming: [], outgoing: [], invites: [], messages: [],
  });

  const snapshot = (friendId: string, requestedMatch?: string): SpectatorView | null => {
    const current = activeMatch.get(friendId) ?? null;
    if (!current || (requestedMatch && requestedMatch !== current)) return null;
    const game = games.get(current);
    const friend = friends.find(value => value.id === friendId);
    if (!game || !friend) return null;
    // The RPC only discovers live games. A pinned watcher may receive the
    // authoritative final snapshot for the same match.
    if (!requestedMatch && game.status !== 'playing') return null;
    return {
      friend: { id: friend.id, username: friend.username },
      matchId: current,
      revision,
      players: game.players.map(player => ({
        id: player.id, name: player.name, character: player.character, ready: true, connected: true,
      })),
      game: getSpectatorGameView(game),
    };
  };

  const social = async (_actor: string, command: SocialCommand): Promise<SocialResponse> => {
    const event = String(command.event);
    const payload = command.payload ?? {};
    socialEvents.push({ event, payload });
    if (event === 'state') return { ok: true, state: state() };
    if (event !== 'spectate') return { ok: false, code: 'VALIDATION' };
    if (persistentFailure) return persistentFailure;
    if (failure) {
      const response = failure;
      failure = null;
      return response;
    }
    const response = {
      ok: true,
      spectator: snapshot(String(payload.friendId ?? ''), typeof payload.matchId === 'string' ? payload.matchId : undefined),
    } as SocialResponse;
    if (!delayNext) return response;
    delayNext = false;
    return await new Promise<SocialResponse>(resolve => pending.push({ resolve }));
  };

  const game = async (_actor: string, command: CloudCommand) => {
    gameEvents.push(command.event);
    return { ok: true, ...(ownRoom ? { room: structuredClone(ownRoom) } : {}) } as const;
  };

  return {
    friends,
    games,
    socialEvents,
    gameEvents,
    social,
    game,
    snapshot,
    spectateCalls: (friendId?: string) => socialEvents.filter(value => value.event === 'spectate' && (!friendId || value.payload.friendId === friendId)),
    setPlaying(friendId: string, playing: boolean, matchId: string | null = playing ? activeMatch.get(friendId) ?? null : null) {
      const friend = friends.find(value => value.id === friendId);
      if (friend) friend.playing = playing;
      activeMatch.set(friendId, matchId);
    },
    replaceMatch(friendId: string, matchId: string, game: GameState) {
      games.set(matchId, game);
      activeMatch.set(friendId, matchId);
      revision += 1;
    },
    update(matchId: string, prepare: (game: GameState) => void) {
      const game = games.get(matchId)!;
      prepare(game);
      game.version += 1;
      revision += 1;
    },
    failNext(response: SocialResponse) { failure = response; },
    failUntilCleared(response: SocialResponse) { persistentFailure = response; },
    clearFailure() { persistentFailure = null; },
    setOwnLobby() {
      ownRoom = {
        code: 'OWN123', hostId: ids[0], myPlayerId: ids[0], status: 'lobby', revision: 7, game: null,
        players: [
          { id: ids[0], name: displayUsernames[0], character: 0, ready: false, connected: true },
          { id: botId, name: 'Komputer_Tetangga', character: 4, ready: true, connected: true, isBot: true },
        ],
      };
    },
    ownRoom: () => ownRoom ? structuredClone(ownRoom) : null,
    delayNext() { delayNext = true; },
    pendingCount: () => pending.length,
    resolvePending(response: SocialResponse) { pending.shift()?.resolve(response); },
  };
}

async function loginAndOpenFriends(context: BrowserContext, page: Page, fixture: ReturnType<typeof spectatorFixture>) {
  calls.length = 0;
  await mockSupabase(context, fixture.game, { social: fixture.social });
  await page.goto('/');
  await page.getByLabel('Username', { exact: true }).fill(usernames[0]);
  await page.getByLabel('Password', { exact: true }).fill('warga-bersama-2026');
  await page.getByRole('button', { name: 'Masuk & mulai main', exact: true }).click();
  await expect(page.getByTestId('account-name')).toHaveText(`Bermain sebagai ${displayUsernames[0]}`);
  await page.locator('.social-nav-button').click();
  await expect(page.getByTestId('social-panel')).toBeVisible();
}

async function startWatching(page: Page, username = displayUsernames[1]) {
  await page.getByRole('button', { name: `Tonton permainan ${username}` }).click();
  const spectator = page.getByTestId('spectator-view');
  await expect(spectator.getByRole('heading', { level: 1, name: `Menonton ${username}` })).toBeVisible();
  return spectator;
}

test('only friends in an active game can be watched, through a public read-only projection', async ({ context, page }) => {
  const fixture = spectatorFixture();
  await loginAndOpenFriends(context, page, fixture);

  const playingFriend = page.locator('.social-friend-row').filter({ hasText: displayUsernames[1] });
  const idleFriend = page.locator('.social-friend-row').filter({ hasText: displayUsernames[2] });
  await expect(playingFriend).toContainText('Sedang bermain');
  await expect(playingFriend.getByRole('button', { name: `Tonton permainan ${displayUsernames[1]}` })).toHaveText('Tonton');
  await expect(idleFriend.getByRole('button', { name: /Tonton/ })).toHaveCount(0);

  const spectator = await startWatching(page);
  await expect(spectator.getByTestId('board-viewport')).toBeVisible();
  await expect(spectator).toContainText('Ronde 1');
  await expect(spectator).toContainText(displayUsernames[1]);
  await expect(spectator).toContainText('Dedi_Tetangga');
  await expect(spectator).toContainText('Rp20.000.000');
  await expect(spectator).toContainText(`${displayUsernames[1]} sedang memimpin meja.`);
  await expect(spectator.getByText('Masih ada kursi kosong')).toHaveCount(0);

  await expect(spectator.locator('[data-action]')).toHaveCount(0);
  await expect(spectator.getByTestId('turn-panel')).toHaveCount(0);
  await expect(page.getByTestId('mobile-controls')).toHaveCount(0);
  await expect(page.getByTestId('room-chat')).toHaveCount(0);
  await expect(page.getByTestId('room-code')).toHaveCount(0);
  await expect(spectator.getByText('Dompetmu', { exact: true })).toHaveCount(0);
  await expect(spectator.getByText('Kartu simpananmu', { exact: true })).toHaveCount(0);
  await expect(spectator.getByText('Main Dukun', { exact: true })).toHaveCount(0);
  await expect(spectator.getByText(/admin abuse/i)).toHaveCount(0);
  await page.screenshot({ path: '.tmp/spectator-desktop.png', fullPage: true });

  expect(fixture.gameEvents.filter(event => ['room:join', 'room:leave', 'room:ready', 'game:action', 'room:heartbeat'].includes(event))).toEqual([]);
  expect(fixture.spectateCalls(ids[1])[0]?.payload).toEqual({ friendId: ids[1] });
});

test('the spectator view fits a 360px viewport without exposing mobile game controls', async ({ context, page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const fixture = spectatorFixture();
  await loginAndOpenFriends(context, page, fixture);
  const spectator = await startWatching(page);

  await expect(spectator.getByTestId('board-viewport')).toBeVisible();
  await expect(page.getByTestId('mobile-controls')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => ({ document: document.documentElement.scrollWidth, viewport: window.innerWidth }))).toEqual({ document: 360, viewport: 360 });
  await page.screenshot({ path: '.tmp/spectator-phone.png', fullPage: true });
});

test('visible spectators poll the pinned match and receive live position, cash, round, and history updates', async ({ context, page }) => {
  const fixture = spectatorFixture();
  await loginAndOpenFriends(context, page, fixture);
  const spectator = await startWatching(page);
  const initialCalls = fixture.spectateCalls(ids[1]).length;

  fixture.update(matchIds[0], game => {
    game.players[0].position = 3;
    game.players[0].cash = 17_654_321;
    game.stateCash = 22_345_679;
    game.round = 2;
    game.turn = 4;
    game.log.push({ id: 100, turn: 4, kind: 'money', text: `${displayUsernames[1]} membayar biaya siaran langsung.` });
  });

  await expect.poll(() => fixture.spectateCalls(ids[1]).length).toBeGreaterThan(initialCalls);
  await expect(spectator).toContainText('Rp17.654.321');
  await expect(spectator).toContainText('Ronde 2');
  await expect(spectator).toContainText(`${displayUsernames[1]} membayar biaya siaran langsung.`);
  await expect(spectator.locator('[data-tile-id="medan"]')).toHaveAttribute('aria-label', new RegExp(`pion ${displayUsernames[1]}`));
  expect(fixture.spectateCalls(ids[1]).at(-1)?.payload.matchId).toBe(matchIds[0]);
});

test('a failed stream can be retried, then clears the board when the session expires or the match becomes unavailable', async ({ context, page }) => {
  const fixture = spectatorFixture();
  fixture.failUntilCleared({ ok: false, code: 'RETRYABLE' });
  await loginAndOpenFriends(context, page, fixture);
  await page.getByRole('button', { name: `Tonton permainan ${displayUsernames[1]}` }).click();

  await expect(page.getByText('Siaran belum tersambung.', { exact: true })).toBeVisible();
  fixture.clearFailure();
  await page.getByRole('button', { name: 'Coba sambungkan lagi', exact: true }).click();
  const spectator = page.getByTestId('spectator-view');
  await expect(spectator.getByTestId('board-viewport')).toBeVisible();

  fixture.failNext({ ok: false, code: 'INVALID_SESSION' });
  const beforeExpiry = fixture.spectateCalls(ids[1]).length;
  await expect.poll(() => fixture.spectateCalls(ids[1]).length).toBeGreaterThan(beforeExpiry);
  await expect(page.getByText('Siaran belum tersambung.', { exact: true })).toBeVisible();
  await expect(spectator.getByTestId('board-viewport')).toHaveCount(0);

  await page.getByRole('button', { name: 'Coba sambungkan lagi', exact: true }).click();
  await expect(spectator.getByTestId('board-viewport')).toBeVisible();
  fixture.setPlaying(ids[1], false);
  const beforeUnavailable = fixture.spectateCalls(ids[1]).length;
  await expect.poll(() => fixture.spectateCalls(ids[1]).length).toBeGreaterThan(beforeUnavailable);
  await expect(spectator.getByText('Pertandingan sudah tidak tersedia.', { exact: true })).toBeVisible();
  await expect(spectator.getByTestId('board-viewport')).toHaveCount(0);
});

test('returning to friends ignores a late response and stops the spectator poller', async ({ context, page }) => {
  const fixture = spectatorFixture();
  await loginAndOpenFriends(context, page, fixture);
  const spectator = await startWatching(page);
  const callsAfterOpen = fixture.spectateCalls(ids[1]).length;

  fixture.delayNext();
  await expect.poll(() => fixture.pendingCount()).toBe(1);
  await spectator.getByRole('button', { name: 'Kembali ke teman', exact: true }).click();
  await expect(page.getByTestId('social-panel')).toBeVisible();
  await expect(page.getByTestId('spectator-view')).toHaveCount(0);

  fixture.resolvePending({ ok: true, spectator: fixture.snapshot(ids[1], matchIds[0]) } as SocialResponse);
  await expect(page.getByTestId('spectator-view')).toHaveCount(0);
  await page.clock.install();
  await page.clock.fastForward(5_000);
  expect(fixture.spectateCalls(ids[1]).length).toBe(callsAfterOpen + 1);
});

test('a hidden tab pauses spectator requests and refreshes immediately when visible again', async ({ context, page }) => {
  const fixture = spectatorFixture();
  await loginAndOpenFriends(context, page, fixture);
  await startWatching(page);
  const visibleCalls = fixture.spectateCalls(ids[1]).length;
  await page.clock.install();
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.fastForward(5_000);
  expect(fixture.spectateCalls(ids[1])).toHaveLength(visibleCalls);

  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => fixture.spectateCalls(ids[1]).length).toBeGreaterThan(visibleCalls);
});

test('a rematch cannot replace the pinned stream, while choosing another friend starts a fresh stream', async ({ context, page }) => {
  const fixture = spectatorFixture();
  fixture.setPlaying(ids[2], true, matchIds[1]);
  await loginAndOpenFriends(context, page, fixture);
  const spectator = await startWatching(page);

  const rematchId = 'spectator-match-bima-rematch';
  fixture.replaceMatch(ids[1], rematchId, makeGame(ids[1], displayUsernames[1], rematchId, 'Fajar_Baru'));
  const beforeRematch = fixture.spectateCalls(ids[1]).length;
  await expect.poll(() => fixture.spectateCalls(ids[1]).length).toBeGreaterThan(beforeRematch);
  await expect(spectator.getByText('Pertandingan sudah tidak tersedia.', { exact: true })).toBeVisible();
  expect(fixture.spectateCalls(ids[1]).at(-1)?.payload.matchId).toBe(matchIds[0]);
  await spectator.getByRole('button', { name: 'Kembali ke teman', exact: true }).click();

  await page.getByRole('button', { name: `Tonton permainan ${displayUsernames[2]}` }).click();
  await expect(page.getByRole('heading', { level: 1, name: `Menonton ${displayUsernames[2]}` })).toBeVisible();
  await expect(page.getByTestId('spectator-view')).toContainText('Eka_Tetangga');
  expect(fixture.spectateCalls(ids[2])[0]?.payload).toEqual({ friendId: ids[2] });
});

test('finished streams show the winner and final public balances without action or rematch controls', async ({ context, page }) => {
  const fixture = spectatorFixture();
  await loginAndOpenFriends(context, page, fixture);
  const spectator = await startWatching(page);
  const liveCalls = fixture.spectateCalls(ids[1]).length;
  fixture.update(matchIds[0], game => {
    game.players[1].status = 'bankrupt';
    game.players[1].cash = 0;
    game.status = 'finished';
    game.winnerId = ids[1];
    game.eliminated = [opponentId];
    game.decision = { kind: 'end', playerId: ids[1], title: 'Permainan selesai', description: 'Negara juara pertama.', options: [] };
    game.log.push({ id: 101, turn: game.turn, kind: 'success', text: `${displayUsernames[1]} bertahan paling lama.` });
  });

  await expect.poll(() => fixture.spectateCalls(ids[1]).length).toBeGreaterThan(liveCalls);
  await expect(spectator).toContainText('Permainan selesai');
  await expect(spectator).toContainText(displayUsernames[1]);
  await expect(spectator).toContainText('bertahan paling lama');
  await expect(spectator.getByRole('button', { name: /Buka meja lagi|rematch/i })).toHaveCount(0);
  await expect(spectator.locator('[data-action]')).toHaveCount(0);
  const finishedCalls = fixture.spectateCalls(ids[1]).length;
  await page.clock.install();
  await page.clock.fastForward(5_000);
  expect(fixture.spectateCalls(ids[1])).toHaveLength(finishedCalls);
});

test('watching a friend outside the current lobby preserves the player own room', async ({ context, page }) => {
  const fixture = spectatorFixture();
  fixture.setOwnLobby();
  calls.length = 0;
  await mockSupabase(context, fixture.game, { social: fixture.social });
  await page.goto('/');
  await page.getByLabel('Username', { exact: true }).fill(usernames[0]);
  await page.getByLabel('Password', { exact: true }).fill('warga-bersama-2026');
  await page.getByRole('button', { name: 'Masuk & mulai main', exact: true }).click();
  await expect(page.getByTestId('room-code')).toHaveText('OWN123');
  await expect(page.locator('.lobby-players .player-row')).toHaveCount(2);
  await expect(page.locator('.lobby-players')).toContainText('Komputer_Tetangga');
  const beforeWatch = fixture.gameEvents.length;

  await page.locator('.social-nav-button').click();
  await expect(page.getByRole('button', { name: `Tonton permainan ${displayUsernames[1]}` })).toBeVisible();
  const spectator = await startWatching(page);
  await expect(spectator.getByTestId('board-viewport')).toBeVisible();
  await spectator.getByRole('button', { name: 'Kembali ke teman', exact: true }).click();
  await page.getByRole('button', { name: 'Meja bermain', exact: true }).click();

  await expect(page.getByTestId('room-code')).toHaveText('OWN123');
  await expect(page.locator('.lobby-players .player-row')).toHaveCount(2);
  await expect(page.locator('.lobby-players')).toContainText(displayUsernames[0]);
  await expect(page.locator('.lobby-players')).toContainText('Komputer_Tetangga');
  expect(fixture.ownRoom()).toMatchObject({ code: 'OWN123', status: 'lobby', revision: 7, players: [{ id: ids[0] }, { id: botId }] });
  expect(fixture.gameEvents.slice(beforeWatch).filter(event => [
    'room:create', 'room:join', 'room:leave', 'room:ready', 'room:start', 'room:add-bot', 'room:remove-bot', 'room:rematch', 'room:abandon', 'game:action',
  ].includes(event))).toEqual([]);
  expect(fixture.spectateCalls(ids[1]).length).toBeGreaterThan(0);
});
