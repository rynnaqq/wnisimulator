import { describe, expect, it } from 'vitest';
import { applyGameAction, CARDS, createGame as createFreshGame, getGameView, resumeGameFlow, TILES } from '../../packages/game/src/index.ts';
import type { GameState } from '../../packages/game/src/types.ts';

const seeds = [
  { id: 'a', name: 'Ani', character: 1 },
  { id: 'b', name: 'Budi', character: 2 },
  { id: 'c', name: 'Citra', character: 3 },
];
const fixed = (...values: number[]) => {
  let index = 0;
  return () => values[index++] ?? 0;
};
// Keep established rule scenarios on their original Rp10m baseline. The fresh
// Rp20m match contract has dedicated coverage in start-two-players.test.ts.
const createGame = (...args: Parameters<typeof createFreshGame>) => {
  const state = createFreshGame(...args);
  state.players.forEach((player) => { player.cash = 10_000_000; });
  return state;
};
const act = (state: GameState, playerId: string, type: string, rng = fixed(0), extra = {}) =>
  applyGameAction(state, playerId, { type, ...extra }, rng);

describe('content completeness', () => {
  it('provides a 40-square board and both complete decks', () => {
    expect(TILES).toHaveLength(40);
    expect(TILES.filter((tile) => tile.kind === 'property')).toHaveLength(25);
    expect(CARDS.filter((card) => card.deck === 'takdir')).toHaveLength(145);
    expect(CARDS.filter((card) => card.deck === 'musibah')).toHaveLength(145);
    const verifyEffects = (effects: (typeof CARDS)[number]['effects']): void => {
      for (const effect of effects) {
        if (effect.type === 'roll') {
          expect(effect.outcomes.flatMap((outcome) => outcome.values).sort()).toEqual([1, 2, 3, 4, 5, 6]);
          effect.outcomes.forEach((outcome) => verifyEffects(outcome.effects));
        }
        if (effect.type === 'choice') effect.options.forEach((option) => verifyEffects(option.effects));
      }
    };
    CARDS.forEach((card) => verifyEffects(card.effects));
  });
});

describe('authoritative turns', () => {
  it('increments the version once and rejects unavailable or out-of-turn actions', () => {
    const state = createGame(seeds, fixed(0));
    expect(() => act(state, 'b', 'roll')).toThrow('Bukan giliran');
    expect(() => act(state, 'a', 'buy')).toThrow('Aksi tidak tersedia');
    const rolled = act(state, 'a', 'roll', fixed(0, 0));
    expect(rolled.version).toBe(1);
    expect(state.version).toBe(0);
    const moved = act(rolled, 'a', 'confirm_dice');
    expect(moved.version).toBe(2);
  });

  it('pays salary only on a physical clockwise wrap and opens building before landing', () => {
    const state = createGame(seeds, fixed(0));
    state.players[0].position = 39;
    state.properties.aceh.ownerId = 'a';
    let next = act(state, 'a', 'roll', fixed(0, 0));
    next = act(next, 'a', 'confirm_dice');
    expect(next.players[0].cash).toBe(11_000_000);
    expect(next.players[0].laps).toBe(1);
    expect(next.decision.kind).toBe('building');
    expect(next.decision.options.some((option) => option.action.type === 'build')).toBe(true);

    const reversed = createGame(seeds, fixed(0));
    reversed.direction = -1;
    reversed.players[0].position = 1;
    let reverseMove = act(reversed, 'a', 'roll', fixed(0, 0));
    reverseMove = act(reverseMove, 'a', 'confirm_dice');
    expect(reverseMove.players[0].position).toBe(39);
    expect(reverseMove.players[0].cash).toBe(10_000_000);
    expect(reverseMove.players[0].laps).toBe(0);
  });

  it('allows one level per property per salary window and supports the level-two upgrade', () => {
    const enterWindow = (level: 0 | 1) => {
      const state = createGame(seeds, fixed(0));
      state.players[0].position = 39;
      state.properties.aceh = { ownerId: 'a', level, toll: false };
      let next = act(state, 'a', 'roll', fixed(0, 0));
      return act(next, 'a', 'confirm_dice');
    };
    let subsidy = enterWindow(0);
    subsidy = act(subsidy, 'a', 'build', fixed(0), { tileId: 'aceh' });
    expect(subsidy.properties.aceh.level).toBe(1);
    expect(subsidy.decision.options.some((option) => option.action.tileId === 'aceh')).toBe(false);

    let okb = enterWindow(1);
    okb = act(okb, 'a', 'build', fixed(0), { tileId: 'aceh' });
    expect(okb.properties.aceh.level).toBe(2);
    expect(okb.decision.options.some((option) => option.action.tileId === 'aceh')).toBe(false);
  });

  it('charges one toll and teleports one hop without recursively resolving the destination', () => {
    const state = createGame(seeds, fixed(0));
    state.players[0].position = 2;
    let next = act(state, 'a', 'roll', fixed(0, 0.2));
    next = act(next, 'a', 'confirm_dice');
    expect(next.players[0].position).toBe(15);
    expect(next.players[0].cash).toBe(9_500_000);
  });

  it('keeps STOP cards private until every active player completes two laps', () => {
    const state = createGame(seeds, fixed(0));
    const stopCount = state.stopDecks.takdir.length + state.stopDecks.musibah.length;
    expect(stopCount).toBeGreaterThan(0);
    expect(getGameView(state, 'a')).not.toHaveProperty('stopDecks');
    expect(getGameView(state, 'a')).not.toHaveProperty('decks');
    state.players.forEach((player) => { player.laps = 2; });
    state.players[0].laps = 1;
    state.players[0].position = 39;
    let next = act(state, 'a', 'roll', fixed(0, 0));
    next = act(next, 'a', 'confirm_dice');
    expect(next.stopActive).toBe(true);
    expect(next.stopDecks.takdir).toHaveLength(0);
    expect(next.stopDecks.musibah).toHaveLength(0);
  });

  it('resolves the landing without granting a doubles Takdir', () => {
    const state = createGame(seeds, fixed(0));
    state.players[0].position = 38;
    state.decks.takdir = ['main-dukun'];
    let next = act(state, 'a', 'roll', fixed(0, 0));
    next = act(next, 'a', 'confirm_dice');
    expect(next.decision.kind).toBe('building');
    expect(next.lastCard).toBeNull();
    next = act(next, 'a', 'finish_building');
    expect(next.turn).toBe(2);
    expect(next.lastCard).toBeNull();
    expect(next.players[0].hand).toEqual([]);
    expect(next.decks.takdir).toEqual(['main-dukun']);
  });

  it('forces buildings to liquidate before land and settles only once enough cash exists', () => {
    const state = createGame(seeds, fixed(0));
    state.players[0].cash = 0;
    state.players[0].position = 2;
    state.properties.aceh = { ownerId: 'a', level: 1, toll: false };
    state.decks.takdir = ['main-dukun'];
    let next = act(state, 'a', 'roll', fixed(0, 0));
    next = act(next, 'a', 'confirm_dice');
    expect(next.decision.kind).toBe('liquidate');
    expect(next.decision.options.some((option) => option.action.type === 'liquidate_building')).toBe(true);
    expect(next.decision.options.some((option) => option.action.type === 'liquidate_property')).toBe(false);
    next = act(next, 'a', 'liquidate_building', fixed(0), { tileId: 'aceh' });
    expect(next.players[0].cash).toBe(175_000);
    expect(next.decision.options.some((option) => option.action.type === 'liquidate_property')).toBe(true);
    next = act(next, 'a', 'liquidate_property', fixed(0), { tileId: 'aceh' });
    expect(next.debt).toBeNull();
    expect(next.players[0].cash).toBe(50_000);
    expect(next.properties.aceh.ownerId).toBe('state');
  });

  it('forces bail debt after the third failed jail attempt', () => {
    const state = createGame(seeds, fixed(0));
    state.players[0].jailed = true;
    state.players[0].position = 10;
    state.players[0].jailAttempts = 2;
    state.players[0].cash = 0;
    state.decision = {
      playerId: 'a', kind: 'jail', title: 'Di Lapas', description: '',
      options: [{ id: 'jail-roll', label: 'Lempar', action: { type: 'jail_roll' } }],
    };
    const next = act(state, 'a', 'jail_roll', fixed(0, 0.2));
    expect(next.players[0].jailed).toBe(false);
    expect(next.debt?.amount).toBe(1_500_000);
    expect(next.decision.kind).toBe('liquidate');
  });

  it('allows any active player to resign without stealing the current decision', () => {
    const state = createGame(seeds, fixed(0));
    state.properties.aceh.ownerId = 'b';
    const next = applyGameAction(state, 'b', { type: 'resign' });
    expect(next.players[1].status).toBe('bankrupt');
    expect(next.properties.aceh.ownerId).toBe('state');
    expect(next.decision.playerId).toBe('a');
    expect(next.version).toBe(1);
  });

  it('completes a deterministic match without a stalled decision', () => {
    let seed = 7;
    const rng = () => ((seed = (seed * 1_664_525 + 1_013_904_223) >>> 0) / 4_294_967_296);
    let state = createGame(seeds, rng);
    for (let actions = 0; actions < 2_000 && state.status === 'playing'; actions += 1) {
      const currentDecision = state.decision;
      const option = currentDecision.options.find((entry) => entry.action.type === 'buy')
        ?? currentDecision.options.find((entry) => entry.action.type === 'build')
        ?? currentDecision.options.find((entry) => entry.action.type === 'confirm_dice')
        ?? currentDecision.options.find((entry) => entry.action.type === 'finish_building')
        ?? currentDecision.options.find((entry) => entry.action.type === 'jail_roll')
        ?? currentDecision.options[0];
      expect(option, JSON.stringify(currentDecision)).toBeDefined();
      state = applyGameAction(state, currentDecision.playerId, option!.action, rng);
    }
    expect(state.status).toBe('finished');
    expect(state.winnerId).toBeTruthy();
  });
});

describe('private views', () => {
  it('shows only the viewer hand and hides another decision options', () => {
    const state = createGame(seeds, fixed(0));
    state.players[0].hand = ['doa-orang-tua'];
    state.players[1].hand = ['main-dukun'];
    const own = getGameView(state, 'a');
    const other = getGameView(state, 'b');
    expect(own.ownHand).toEqual(['doa-orang-tua']);
    expect(own.players[1].handCount).toBe(1);
    expect(JSON.stringify(own)).not.toContain('main-dukun');
    expect(other.decision.options).toEqual([]);
  });
});

describe('automatic turn completion', () => {
  it('resumes only old completed turns without mutating or repeatedly advancing the saved state', () => {
    const state = createGame(seeds, fixed(0));
    state.decision = { playerId: 'a', kind: 'end', title: '', description: '', options: [{ id: 'end', label: '', action: { type: 'end_turn' } }] };
    const next = resumeGameFlow(state, fixed(0));
    expect(next).toMatchObject({ version: 1, turn: 2, turnIndex: 1, decision: { playerId: 'b', kind: 'roll' } });
    expect(state).toMatchObject({ version: 0, turn: 1, turnIndex: 0, decision: { kind: 'end' } });
    expect(resumeGameFlow(next, fixed(0))).toBe(next);

    state.decision.options = [{ id: 'skip', label: '', action: { type: 'skip_turn' } }];
    expect(resumeGameFlow(state, fixed(0))).toBe(state);
    const finished = applyGameAction(createGame(seeds.slice(0, 2), fixed(0)), 'a', { type: 'resign' }, fixed(0));
    expect(finished).toMatchObject({ status: 'finished', winnerId: 'b', decision: { kind: 'end', options: [] } });
    expect(resumeGameFlow(finished, fixed(0))).toBe(finished);
  });

  it('advances after a completed landing once and waits for the next player to roll', () => {
    const state = createGame(seeds, fixed(0));
    state.players[0].position = 2;
    state.reverseTurns = 2;
    state.buildBanTurns = 2;
    let next = act(state, 'a', 'roll', fixed(0, 0.2));
    next = act(next, 'a', 'confirm_dice');

    expect(next.players[0].position).toBe(15);
    expect(next.players[0].cash).toBe(9_500_000);
    expect(next.turn).toBe(2);
    expect(next.turnIndex).toBe(1);
    expect(next.version).toBe(2);
    expect(next.reverseTurns).toBe(1);
    expect(next.buildBanTurns).toBe(1);
    expect(next.dice).toEqual([]);
    expect(next.decision.playerId).toBe('b');
    expect(next.decision.options.map((option) => option.action.type)).toEqual(['roll']);
    expect(() => act(next, 'a', 'end_turn')).toThrow('Bukan giliran');
    expect(() => act(next, 'b', 'end_turn')).toThrow('Aksi tidak tersedia');
    expect(next.turn).toBe(2);
  });

  it.each(['buy', 'decline_buy'])('keeps the property choice and advances after %s', (type) => {
    let state = createGame(seeds, fixed(0));
    state = act(state, 'a', 'roll', fixed(0, 0.2));
    state = act(state, 'a', 'confirm_dice');
    expect(state.decision.kind).toBe('buy');
    expect(state.turn).toBe(1);

    state = act(state, 'a', type, fixed(0), { tileId: 'medan' });
    expect(state.properties.medan.ownerId).toBe(type === 'buy' ? 'a' : null);
    expect(state.turn).toBe(2);
    expect(state.decision.playerId).toBe('b');
    expect(state.decision.kind).toBe('roll');
  });

  it('advances after a doubles property choice without drawing a bonus card', () => {
    let state = createGame(seeds, fixed(0));
    state.players[0].position = 1;
    state.decks.takdir = ['baterai-sekarat', 'main-dukun'];
    state = act(state, 'a', 'roll', fixed(0, 0));
    state = act(state, 'a', 'confirm_dice');
    expect(state.decision.kind).toBe('buy');
    expect(state.lastCard).toBeNull();
    state = act(state, 'a', 'decline_buy', fixed(0), { tileId: 'medan' });
    expect(state.turn).toBe(2);
    expect(state.decision.kind).toBe('roll');
    expect(state.pendingDoubles).toBe(false);
    expect(state.decision.playerId).toBe('b');
    expect(state.lastCard).toBeNull();
    expect(state.players[0].hand).toEqual([]);
    expect(state.decks.takdir).toEqual(['baterai-sekarat', 'main-dukun']);
    expect(state.discards.takdir).toEqual([]);
  });

  it('keeps nested card rolls and applies the result before advancing', () => {
    let state = createGame(seeds, fixed(0));
    state.players[0].position = 9;
    state.decks.takdir = ['baru-pesanan'];
    state = act(state, 'a', 'roll', fixed(0, 0.2));
    state = act(state, 'a', 'confirm_dice');
    expect(state.decision.kind).toBe('choice');
    state = act(state, 'a', 'choose', fixed(0), { optionId: 'risiko' });
    expect(state.turn).toBe(1);
    expect(state.decision.options.map((option) => option.action.type)).toEqual(['effect_roll']);

    state = act(state, 'a', 'effect_roll', fixed(0.9));
    expect(state.players[0].cash).toBe(11_000_000);
    expect(state.lastCard?.die).toBe(6);
    expect(state.turn).toBe(2);
    expect(state.decision.playerId).toBe('b');
  });

  it.each(['resolve_card', 'shield_card'])('preserves the shield decision and advances after %s', (type) => {
    let state = createGame(seeds, fixed(0));
    state.players[0].position = 4;
    state.players[0].hand = ['doa-orang-tua'];
    state.decks.musibah = ['baru-berkas'];
    state = act(state, 'a', 'roll', fixed(0, 0.2));
    state = act(state, 'a', 'confirm_dice');
    expect(state.decision.kind).toBe('card');
    expect(state.turn).toBe(1);
    const option = state.decision.options.find((entry) => entry.action.type === type)!;
    state = applyGameAction(state, 'a', option.action, fixed(0));

    expect(state.players[0].cash).toBe(type === 'shield_card' ? 10_000_000 : 9_700_000);
    expect(state.turn).toBe(2);
    expect(state.decision.playerId).toBe('b');
  });

  it('settles every payer debt in a card queue before advancing the original turn', () => {
    let state = createGame(seeds, fixed(0));
    state.players[0].position = 9;
    state.players[1].cash = 0;
    state.players[2].cash = 0;
    state.properties.aceh.ownerId = 'b';
    state.properties.medan.ownerId = 'c';
    state.decks.takdir = ['arisan'];
    state = act(state, 'a', 'roll', fixed(0, 0.2));
    state = act(state, 'a', 'confirm_dice');
    expect(state.decision.kind).toBe('liquidate');
    expect(state.decision.playerId).toBe('b');
    expect(state.turn).toBe(1);

    state = act(state, 'b', 'liquidate_property', fixed(0), { tileId: 'aceh' });
    expect(state.decision.kind).toBe('liquidate');
    expect(state.decision.playerId).toBe('c');
    expect(state.turn).toBe(1);
    state = act(state, 'c', 'liquidate_property', fixed(0), { tileId: 'medan' });
    expect(state.players.map((player) => player.cash)).toEqual([10_600_000, 75_000, 125_000]);
    expect(state.debt).toBeNull();
    expect(state.queue).toEqual([]);
    expect(state.turn).toBe(2);
    expect(state.decision.playerId).toBe('b');
    expect(state.decision.kind).toBe('roll');
  });

  it.each([
    { action: 'jail_pay', attempts: 0, jailed: false, cash: 8_500_000 },
    { action: 'jail_roll', attempts: 0, jailed: true, cash: 10_000_000 },
    { action: 'jail_roll', attempts: 2, jailed: false, cash: 8_500_000 },
  ])('advances after jail resolution $action with $attempts prior failures', ({ action, attempts, jailed, cash }) => {
    const state = createGame(seeds, fixed(0));
    state.players[0].jailed = true;
    state.players[0].position = 10;
    state.players[0].jailAttempts = attempts;
    state.decision = { playerId: 'a', kind: 'jail', title: '', description: '', options: [{ id: action, label: '', action: { type: action } }] };
    const next = act(state, 'a', action, fixed(0, 0.2));
    expect(next.players[0].jailed).toBe(jailed);
    expect(next.players[0].cash).toBe(cash);
    expect(next.turn).toBe(2);
    expect(next.decision.playerId).toBe('b');
    expect(next.pendingContext).toBeNull();
  });

  it('waits for bail debt to be settled before advancing', () => {
    let state = createGame(seeds, fixed(0));
    state.players[0].jailed = true;
    state.players[0].position = 10;
    state.players[0].cash = 0;
    state.properties.jakarta.ownerId = 'a';
    state.decision = { playerId: 'a', kind: 'jail', title: '', description: '', options: [{ id: 'pay', label: '', action: { type: 'jail_pay' } }] };
    state = act(state, 'a', 'jail_pay');
    expect(state.decision.kind).toBe('liquidate');
    expect(state.turn).toBe(1);
    state = act(state, 'a', 'liquidate_property', fixed(0), { tileId: 'jakarta' });
    expect(state.players[0].cash).toBe(500_000);
    expect(state.debt).toBeNull();
    expect(state.turn).toBe(2);
    expect(state.decision.playerId).toBe('b');
  });
});

describe('stored cards and timed effects', () => {
  it('uses only the two base dice to determine doubles with Pewaris', () => {
    const state = createGame(seeds, fixed(0));
    state.players[0].hand = ['pewaris'];
    state.decision.options.push({ id: 'heir', label: 'Pakai Pewaris', action: { type: 'roll', cardId: 'pewaris' } });
    const heirRoll = state.decision.options.find((option) => option.action.cardId === 'pewaris')!;
    let next = applyGameAction(state, 'a', heirRoll.action, fixed(0, 0.2, 0));
    expect(next.dice).toEqual([1, 2, 1]);
    next = applyGameAction(next, 'a', { type: 'confirm_dice' });
    expect(next.lastCard).toBeNull();
    expect(next.pendingDoubles).toBe(false);
    expect(next.players[0].hand).toEqual([]);
  });

  it('projects stored card IDs and emits the UI-compatible Main Dukun actions', () => {
    const state = createGame(seeds, fixed(0));
    state.players[0].hand = ['main-dukun'];
    const rolled = act(state, 'a', 'roll', fixed(0, 0.2));
    const alterations = rolled.decision.options.filter((option) => option.action.type === 'alter_die');
    expect(alterations).toHaveLength(12);
    expect(alterations[0].label).toBe('Dadu 1: jadikan 1');
    expect(getGameView(rolled, 'a').ownHand).toEqual(['main-dukun']);
    const altered = applyGameAction(rolled, 'a', alterations.at(-1)!.action);
    expect(altered.dice[1]).toBe(6);
    expect(altered.players[0].hand).toEqual([]);
    expect(altered.discards.takdir).toContain('main-dukun');
  });

  it('uses the selected shield card ID and leaves a second shield stored', () => {
    const state = createGame(seeds, fixed(0));
    state.players[0].hand = ['doa-orang-tua', 'baru-kerja-bakti'];
    state.players[0].position = 4;
    state.decks.musibah = ['baru-berkas'];
    const rng = fixed(0, 0.2);
    let next = applyGameAction(state, 'a', { type: 'roll' }, rng);
    next = applyGameAction(next, 'a', { type: 'confirm_dice' }, rng);
    const shield = next.decision.options.find((option) => option.action.type === 'shield_card');
    expect(shield?.action.cardId).toBe('doa-orang-tua');
    next = applyGameAction(next, 'a', shield!.action, rng);
    expect(next.players[0].hand).toEqual(['baru-kerja-bakti']);
    expect(next.discards.takdir).toContain('doa-orang-tua');
    expect(next.discards.musibah).toContain('baru-berkas');
  });

  it('reshuffles remaining cards, discards, and STOP exactly once while excluding held cards', () => {
    const state = createGame(seeds, fixed(0));
    state.players.forEach((player) => { player.laps = 2; });
    state.players[0].laps = 1;
    state.players[0].position = 39;
    state.players[0].hand = ['doa-orang-tua'];
    state.decks = { takdir: ['arisan'], musibah: ['baru-berkas'] };
    state.discards = { takdir: ['main-dukun'], musibah: ['baru-kurir'] };
    state.stopDecks = { takdir: ['psn'], musibah: ['groundbreaking'] };
    let next = act(state, 'a', 'roll', fixed(0, 0));
    next = act(next, 'a', 'confirm_dice', fixed(0.4, 0.3, 0.2, 0.1));
    expect(next.stopActive).toBe(true);
    expect(next.discards).toEqual({ takdir: [], musibah: [] });
    expect([...next.decks.takdir].sort()).toEqual(['arisan', 'main-dukun', 'psn'].sort());
    expect([...next.decks.musibah].sort()).toEqual(['baru-berkas', 'baru-kurir', 'groundbreaking'].sort());
    expect(next.decks.takdir).not.toContain('doa-orang-tua');
  });

  it('expires reverse movement after one full active-player round', () => {
    let state = createGame(seeds, fixed(0));
    state.direction = -1;
    state.reverseTurns = 3;
    state.buildBanTurns = 3;
    state.players.forEach((player) => { player.position = 13; });
    for (let ended = 0; ended < 3; ended += 1) {
      const playerId = state.players[state.turnIndex].id;
      state = act(state, playerId, 'roll', fixed(0, 0.2));
      state = act(state, playerId, 'confirm_dice');
      expect(state.direction).toBe(ended < 2 ? -1 : 1);
      expect(state.reverseTurns).toBe(ended < 2 ? 2 - ended : 0);
      expect(state.buildBanTurns).toBe(2 - ended);
      expect(state.turn).toBe(ended + 2);
    }
  });

  it('returns from Bekasi after exactly one skipped turn without resolving the return tile', () => {
    const state = createGame(seeds, fixed(0));
    state.players[0].position = -1;
    state.players[0].bekasiReturn = 7;
    state.players[0].skipTurns = 1;
    state.decision = { playerId: 'a', kind: 'end', title: '', description: '', options: [{ id: 'skip', label: 'Lewati giliran', action: { type: 'skip_turn' } }] };
    const beforeLogs = state.log.length;
    const next = applyGameAction(state, 'a', { type: 'skip_turn' });
    expect(next.players[0].position).toBe(7);
    expect(next.players[0].bekasiReturn).toBeNull();
    expect(next.players[0].skipTurns).toBe(0);
    expect(next.log).toHaveLength(beforeLogs);
    expect(next.turnIndex).toBe(1);
  });

  it('moves on jail doubles and draws only the Takdir from the landing tile', () => {
    const state = createGame(seeds, fixed(0));
    state.players[0].jailed = true;
    state.players[0].position = 10;
    state.decks.takdir = ['main-dukun', 'arisan'];
    state.decision = { playerId: 'a', kind: 'jail', title: '', description: '', options: [{ id: 'roll', label: 'Lempar', action: { type: 'jail_roll' } }] };
    const next = applyGameAction(state, 'a', { type: 'jail_roll' }, fixed(0, 0));
    expect(next.players[0].jailed).toBe(false);
    expect(next.players[0].position).toBe(12);
    expect(next.players[0].hand).toContain('main-dukun');
    expect(next.lastCard?.cardId).toBe('main-dukun');
    expect(next.decks.takdir).toEqual(['arisan']);
    expect(next.players[0].cash).toBe(10_000_000);
  });
});

describe('decision invalidation and turn cleanup', () => {
  it('removes a Sengketa target when its owner resigns and skips an empty target prompt', () => {
    const state = createGame(seeds, fixed(0));
    state.properties.medan = { ownerId: 'b', level: 1, toll: false };
    state.pendingContext = { type: 'target', effect: { type: 'steal' } };
    state.decision = {
      playerId: 'a', kind: 'target', title: 'Pilih sertifikat', description: '',
      options: [{ id: 'medan', label: 'Ambil Medan', action: { type: 'select_target', tileId: 'medan' } }],
    };
    const afterResign = applyGameAction(state, 'b', { type: 'resign' });
    expect(afterResign.properties.medan.ownerId).toBe('state');
    expect(afterResign.pendingContext).toBeNull();
    expect(afterResign.decision).toMatchObject({ kind: 'roll', playerId: 'c' });
    expect(afterResign.turn).toBe(2);
    expect(() => applyGameAction(afterResign, 'a', { type: 'select_target', tileId: 'medan' })).toThrow('Bukan giliran');
  });

  it('does not carry a bankrupt player’s pending doubles fate into the next jailed turn', () => {
    const state = createGame(seeds, fixed(0));
    state.players[0].position = 27;
    state.players[0].cash = 0;
    state.players[1].jailed = true;
    state.players[1].position = 10;
    state.properties.yogyakarta = { ownerId: 'c', level: 0, toll: false };
    state.decks.takdir = ['arisan'];
    let next = applyGameAction(state, 'a', { type: 'roll' }, fixed(0, 0));
    next = applyGameAction(next, 'a', { type: 'confirm_dice' });
    expect(next.pendingDoubles).toBe(true);
    expect(next.decision.kind).toBe('rent');
    expect(next.rent).toMatchObject({ playerId: 'a', tileId: 'yogyakarta', creditorId: 'c' });
    next = applyGameAction(next, 'a', { type: 'pay_rent', tileId: 'yogyakarta' });
    expect(next.decision.kind).toBe('liquidate');
    next = applyGameAction(next, 'a', { type: 'bankrupt' });
    expect(next.decision.kind).toBe('jail');
    expect(next.pendingDoubles).toBe(false);
    next = applyGameAction(next, 'b', { type: 'jail_quiz_start' }, fixed(0, 0.2));
    expect(next.lastCard).toBeNull();
    expect(next.players[1].cash).toBe(10_000_000);
  });

  it('conserves a composite stored card when its owner bankrupts before the hold effect', () => {
    const state = createGame(seeds, fixed(0));
    state.players[0].position = 9;
    state.players[0].cash = 0;
    state.decks.takdir = ['baru-pompa'];
    let next = applyGameAction(state, 'a', { type: 'roll' }, fixed(0, 0.2));
    next = applyGameAction(next, 'a', { type: 'confirm_dice' });
    expect(next.decision.kind).toBe('liquidate');
    next = applyGameAction(next, 'a', { type: 'bankrupt' });
    const zones = [
      ...next.decks.takdir, ...next.discards.takdir, ...next.stopDecks.takdir,
      ...next.players.flatMap((player) => player.hand),
    ];
    expect(zones.filter((cardId) => cardId === 'baru-pompa')).toHaveLength(1);
    expect(next.discards.takdir).toContain('baru-pompa');
  });
});

describe('Pertamina fuel tile', () => {
  it('charges Rp16.000 per liter based on the total dice rolled to reach Pertamina', () => {
    const state = createGame(seeds, fixed(0));
    const pertaminaIndex = TILES.findIndex((tile) => tile.id === 'pertamina');
    expect(pertaminaIndex).toBe(34);
    expect(TILES[pertaminaIndex]?.kind).toBe('pertamina');

    state.players[0].position = 27;
    const beforePlayerCash = state.players[0].cash;
    const beforeStateCash = state.stateCash;
    let next = applyGameAction(state, 'a', { type: 'roll' }, fixed(0.4, 0.6)); // dice: 3 + 4 = 7
    expect(next.dice).toEqual([3, 4]);
    next = applyGameAction(next, 'a', { type: 'confirm_dice' });

    expect(next.players[0].position).toBe(34);
    expect(next.players[0].cash).toBe(beforePlayerCash - 7 * 16_000);
    expect(next.stateCash).toBe(beforeStateCash + 7 * 16_000);
    expect(next.landings?.at(-1)).toMatchObject({
      playerId: 'a',
      tileId: 'pertamina',
      tileName: 'Pertamina',
      description: 'Isi bensin 7 liter × Rp16.000 = Rp112.000.',
    });
    expect(next.log.some((entry) => entry.text.includes('membayar Rp112.000 kepada Negara (bensin Pertamina 7 liter)'))).toBe(true);
    expect(next.turn).toBe(2);
    expect(next.decision.playerId).toBe('b');
  });

  it('uses edited Main Dukun or 3-dice Pewaris totals and triggers liquidation when cash is short', () => {
    const state = createGame(seeds, fixed(0));
    state.players[0].position = 22;
    state.players[0].hand = ['pewaris', 'main-dukun'];
    state.players[0].cash = 100_000;
    state.properties.aceh = { ownerId: 'a', level: 0, toll: false };

    let next = applyGameAction(state, 'a', { type: 'roll' }, fixed(0.5, 0.5));
    const alterOption = next.decision.options.find((option) => option.action.type === 'alter_die' && option.action.value === 6)!;
    next = applyGameAction(next, 'a', alterOption.action);
    const steps = next.dice.reduce((sum, value) => sum + value, 0);
    next.players[0].position = 34 - steps;
    next = applyGameAction(next, 'a', { type: 'confirm_dice' });

    expect(next.players[0].position).toBe(34);
    expect(next.decision.kind).toBe('liquidate');
    expect(next.debt).toMatchObject({
      playerId: 'a',
      creditorId: 'state',
      amount: steps * 16_000,
      reason: `bensin Pertamina ${steps} liter`,
    });
  });

  it('moves the player from the landed tile to Pertamina and resolves fuel payment on Kehabisan Bensin card', () => {
    const state = createGame(seeds, fixed(0));
    state.players[0].position = 2;
    state.decks.musibah = ['baru-kehabisan-bensin'];
    const beforeCash = state.players[0].cash;

    let next = applyGameAction(state, 'a', { type: 'roll' }, fixed(0.2, 0.4)); // dice: 2 + 3 = 5 -> lands on musibah-1 (index 7)
    expect(next.dice).toEqual([2, 3]);
    next = applyGameAction(next, 'a', { type: 'confirm_dice' });

    expect(next.lastCard?.cardId).toBe('baru-kehabisan-bensin');
    expect(next.players[0].position).toBe(34);
    expect(next.players[0].laps).toBe(0);
    expect(next.players[0].cash).toBe(beforeCash - 5 * 16_000);
    expect(next.stateCash).toBe(5 * 16_000);
    expect(next.landings?.map((entry) => entry.tileId)).toEqual(['musibah-1', 'pertamina']);
  });

  it('lets player choose walking to Pertamina or buying retail fuel on Indikator Bensin Menyala card', () => {
    const state = createGame(seeds, fixed(0));
    state.players[0].position = 9;
    state.decks.takdir = ['baru-spbu-angkut-bensin'];
    const beforeCash = state.players[0].cash;

    let next = applyGameAction(state, 'a', { type: 'roll' }, fixed(0, 0.2)); // dice: 1 + 2 = 3 -> lands on takdir-2 (index 12)
    next = applyGameAction(next, 'a', { type: 'confirm_dice' });
    expect(next.decision.kind).toBe('choice');

    const walked = applyGameAction(structuredClone(next), 'a', { type: 'choose', optionId: 'ke-pertamina' });
    expect(walked.players[0].position).toBe(34);
    expect(walked.players[0].cash).toBe(beforeCash - 3 * 16_000);

    const retail = applyGameAction(structuredClone(next), 'a', { type: 'choose', optionId: 'eceran' });
    expect(retail.players[0].position).toBe(12);
    expect(retail.players[0].cash).toBe(beforeCash - 250_000);
  });
});


