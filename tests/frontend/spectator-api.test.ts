import { describe, expect, it } from 'vitest';
import { createGame, getSpectatorGameView } from '../../packages/game/src/index';
import { validateSocialResponse } from '../../apps/web/src/social-api';

function view() {
  const friend = { id: '20000000-0000-4000-8000-000000000002', username: 'Bima' };
  const game = createGame([
    { id: friend.id, name: friend.username, character: 1 },
    { id: '30000000-0000-4000-8000-000000000003', name: 'Citra', character: 2 },
  ]);
  return { friend, matchId: 'test-match', revision: 1, game: getSpectatorGameView(game), players: game.players.map(player => ({ id: player.id, name: player.name, character: player.character, ready: true, connected: true })) };
}

describe('spectator browser protocol', () => {
  it('keeps a valid public projection and an explicit unavailable result', () => {
    const spectator = view();
    expect(validateSocialResponse({ ok: true, spectator })).toEqual({ ok: true, spectator });
    expect(validateSocialResponse({ ok: true, spectator: null })).toEqual({ ok: true, spectator: null });
    expect(validateSocialResponse({ ok: true, record: { secret: 'private-room' } })).toEqual({ ok: true });
  });

  it('rejects incomplete boards, private hands and invalid match revisions', () => {
    for (const mutate of [
      (value: ReturnType<typeof view>) => { value.game.ownHand = ['private-card']; },
      (value: ReturnType<typeof view>) => { value.revision = NaN; },
      (value: ReturnType<typeof view>) => { value.matchId = ''; },
      (value: ReturnType<typeof view>) => { value.game.players = []; },
      (value: ReturnType<typeof view>) => { value.game.players[0].cash = Infinity; },
    ]) {
      const spectator = view(); mutate(spectator);
      expect(validateSocialResponse({ ok: true, spectator })).toBeNull();
    }
    expect(validateSocialResponse({ ok: true, spectator: { friend: { id: 'x', username: 'x' } } })).toBeNull();
  });

  it('accepts older friend lists and validates the new playing status', () => {
    const base = { incoming: [], outgoing: [], invites: [], messages: [] };
    const friend = view().friend;
    expect(validateSocialResponse({ ok: true, state: { ...base, friends: [friend] } })?.ok).toBe(true);
    expect(validateSocialResponse({ ok: true, state: { ...base, friends: [{ ...friend, playing: true }] } })?.state?.friends[0].playing).toBe(true);
    expect(validateSocialResponse({ ok: true, state: { ...base, friends: [{ ...friend, playing: 'true' }] } })).toBeNull();
  });
});
