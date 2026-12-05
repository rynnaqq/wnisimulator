import { describe, expect, it, vi } from 'vitest';
import { createGame, getGameView, getSpectatorGameView } from '../../packages/game/src/index.ts';
import { createSocialService } from '../../packages/social/src/index.ts';
import type { CloudRoom } from '../../packages/cloud/src/types.ts';

const A = '10000000-0000-4000-8000-000000000001';
const B = '20000000-0000-4000-8000-000000000002';
const C = '30000000-0000-4000-8000-000000000003';
const D = '40000000-0000-4000-8000-000000000004';
const BOT = '50000000-0000-4000-8000-000000000005';
const SESSION = 'a0000000-0000-4000-8000-000000000001';

function privateRoom(): CloudRoom {
  const game = createGame([
    { id: B, name: 'BiMa', character: 0 },
    { id: C, name: 'CiTrA', character: 1 },
    { id: D, name: 'DEDI', character: 2 },
    { id: BOT, name: 'Komputer 4', character: 3 },
  ], () => 0);
  game.matchId = 'match-one';
  game.players[0].hand = ['arisan'];
  game.adminAbuse = {
    enabled: true, used: true, activatedBy: D, effects: {},
    history: [{ id: 1, turn: 1, actorId: D, action: { type: 'toggle', enabled: true }, text: 'Admin Abuse diaktifkan.' }],
  };
  game.jailQuiz = { id: 'private-quiz', playerId: B, questionId: 'proklamasi', order: [0, 1, 2, 3], startedAt: 1, expiresAt: 10_001 };
  game.jailQuizResult = {
    id: 'private-result', playerId: B, outcome: 'wrong', attemptsUsed: 1,
    correctAnswer: 'Rahasia', source: { title: 'Sumber', url: 'https://example.test' }, exhausted: false, penalty: 0,
  };
  game.events = [{ id: 1, turn: 1, kind: 'card_drawn', cardId: 'arisan', playerId: B, blockedByAdmin: true }];
  game.lastCard = { cardId: 'arisan', playerId: B, blockedByAdmin: true };
  game.log.push({ id: 999, turn: 1, kind: 'danger', text: 'Admin Abuse mengubah hasil.', adminOnly: true });

  const now = Date.now();
  return {
    code: 'ABC123', hostId: B, status: 'playing', revision: 17, game,
    createdAt: 1_800_000_000_000, updatedAt: now,
    players: [
      { id: B, name: 'BiMa', character: 0, ready: true, lastSeenAt: now },
      { id: C, name: 'CiTrA', character: 1, ready: true, lastSeenAt: now, isAdmin: true, showAdminBadge: false },
      { id: D, name: 'DEDI', character: 2, ready: true, lastSeenAt: now, isAdmin: true, showAdminBadge: true },
      { id: BOT, name: 'Komputer 4', character: 3, ready: true, lastSeenAt: 0, isBot: true, isAdmin: true },
    ],
  };
}

describe('friend spectator service and projection', () => {
  it('uses the dedicated read RPC with strict payload validation and no social receipt command', async () => {
    const room = privateRoom();
    const rpc = vi.fn().mockResolvedValue({ data: { ok: true, record: room, friend: { id: B, username: 'BiMa' } }, error: null });
    const service = createSocialService({ rpc });
    await expect(service.execute(A, SESSION, {
      requestId: 'watch-1', event: 'spectate', payload: { friendId: B, matchId: 'match-one' },
    })).resolves.toMatchObject({ ok: true, spectator: { friend: { id: B }, matchId: 'match-one', revision: 17 } });
    expect(rpc).toHaveBeenCalledWith('wni_spectate_friend', {
      p_actor: A, p_session_id: SESSION, p_friend_id: B, p_match_id: 'match-one',
    });
    expect(rpc).toHaveBeenCalledTimes(1);

    for (const payload of [
      { friendId: B, actorId: A },
      { friendId: B, matchId: '' },
      { friendId: B, matchId: 'contains spaces' },
      { friendId: 'not-a-uuid' },
    ]) {
      await expect(service.execute(A, SESSION, { requestId: 'bad-watch', event: 'spectate', payload }))
        .resolves.toMatchObject({ ok: false, code: 'VALIDATION' });
    }
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('returns only the public spectator contract and never borrows the friend participant identity', async () => {
    const room = privateRoom();
    const rpc = vi.fn().mockResolvedValue({ data: { ok: true, record: room, friend: { id: B, username: 'BiMa' } }, error: null });
    const response = await createSocialService({ rpc }).execute(A, SESSION, {
      requestId: 'watch-public', event: 'spectate', payload: { friendId: B },
    });
    const spectator = response.spectator!;

    expect(spectator).toEqual(expect.objectContaining({
      friend: { id: B, username: 'BiMa' }, matchId: 'match-one', revision: 17,
    }));
    expect(spectator.players.find((player) => player.id === C)?.isAdmin).toBeUndefined();
    expect(spectator.players.find((player) => player.id === D)?.isAdmin).toBe(true);
    expect(spectator.players.find((player) => player.id === BOT)?.isAdmin).toBeUndefined();
    expect(spectator.players.find((player) => player.id === BOT)?.connected).toBe(true);
    expect(spectator.game.ownHand).toEqual([]);
    expect(spectator.game.players.find((player) => player.id === B)?.handCount).toBe(1);
    expect(spectator.game.decision.options).toEqual([]);
    expect(getGameView(room.game!, B).decision.options.length).toBeGreaterThan(0);
    expect(spectator.game).not.toHaveProperty('jailQuiz');
    expect(spectator.game).not.toHaveProperty('jailQuizResult');
    expect(spectator.game).not.toHaveProperty('adminAbuse');
    expect(spectator.game.events).toEqual([]);
    expect(spectator.game.lastCard).toBeNull();

    const serialized = JSON.stringify(spectator);
    expect(serialized).not.toMatch(/"code"|hostId|myPlayerId|lastSeenAt|showAdminBadge|adminAbuse|adminOnly|blockedByAdmin|jailQuiz|decks|discards|stopDecks|private-quiz|Rahasia/);
  });

  it('returns null for an unavailable watch and derives a stable fallback match id for legacy games', async () => {
    const unavailable = createSocialService({ rpc: vi.fn().mockResolvedValue({ data: { ok: true, record: null }, error: null }) });
    await expect(unavailable.execute(A, SESSION, {
      requestId: 'watch-none', event: 'spectate', payload: { friendId: B },
    })).resolves.toEqual({ ok: true, spectator: null });

    const room = privateRoom();
    delete room.game!.matchId;
    const legacy = createSocialService({ rpc: vi.fn().mockResolvedValue({
      data: { ok: true, record: room, friend: { id: B, username: 'BiMa' } }, error: null,
    }) });
    await expect(legacy.execute(A, SESSION, {
      requestId: 'watch-legacy', event: 'spectate', payload: { friendId: B },
    })).resolves.toMatchObject({ spectator: { matchId: String(room.createdAt) } });
  });

  it('keeps the neutral game-view getter read-only and viewer-free', () => {
    const game = privateRoom().game!;
    const before = structuredClone(game);
    const view = getSpectatorGameView(game);
    expect(game).toEqual(before);
    expect(view.ownHand).toEqual([]);
    expect(view.decision.options).toEqual([]);
  });
});
