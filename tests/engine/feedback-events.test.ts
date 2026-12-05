import { describe, expect, it } from 'vitest';
import { applyGameAction, createGame as createFreshGame, getGameView } from '../../packages/game/src/index.ts';
import type { GameAction, GameState } from '../../packages/game/src/types.ts';

const seeds = [
  { id: 'a', name: 'Ani', character: 1 },
  { id: 'b', name: 'Budi', character: 2 },
];
const fixed = (...values: number[]) => {
  let index = 0;
  return () => values[index++] ?? 0;
};
// Event amounts use an intentional Rp10m fixture so each assertion isolates the
// journaled delta. Fresh starts have separate Rp20m coverage.
const createGame = (...args: Parameters<typeof createFreshGame>) => {
  const state = createFreshGame(...args);
  state.players.forEach((player) => { player.cash = 10_000_000; });
  return state;
};
const act = (state: GameState, playerId: string, action: GameAction, rng = fixed(0)) =>
  applyGameAction(state, playerId, action, rng);

function drawMusibah(doubles = false): GameState {
  let state = createGame(seeds, fixed(0));
  state.players[0].position = doubles ? 5 : 4;
  state.decks.musibah = ['rupiah-melemah'];
  state.decks.takdir = ['main-dukun'];
  state = act(state, 'a', { type: 'roll' }, doubles ? fixed(0, 0) : fixed(0, 0.2));
  return act(state, 'a', { type: 'confirm_dice' });
}

describe('public game feedback journal', () => {
  it('preserves a received card when its automatic effect advances the turn', () => {
    let state = createGame(seeds, fixed(0));
    state.players[0].position = 9;
    state.decks.takdir = ['main-dukun'];
    state = act(state, 'a', { type: 'roll' }, fixed(0, 0.2));
    state = act(state, 'a', { type: 'confirm_dice' });

    expect(state.turn).toBe(2);
    expect(state.players[0].hand).toEqual(['main-dukun']);
    expect(state.events).toEqual([
      { id: 1, turn: 1, playerId: 'a', kind: 'card_drawn', cardId: 'main-dukun' },
    ]);
  });

  it('preserves the card die and actual outcome after automatic turn advance clears dice', () => {
    const before = drawMusibah();
    const state = act(before, 'a', { type: 'effect_roll' }, fixed(0.9));

    expect(state.turn).toBe(2);
    expect(state.dice).toEqual([]);
    expect(state.players[0].cash).toBe(9_900_000);
    expect(state.events).toEqual([
      { id: 1, turn: 1, playerId: 'a', kind: 'card_drawn', cardId: 'rupiah-melemah' },
      { id: 2, turn: 1, playerId: 'a', kind: 'dice_rolled', context: 'card', values: [6], cardId: 'rupiah-melemah', outcome: 'Tetap di tempat. Bayar Rp100.000 ke Negara.' },
    ]);
    expect(before.lastCard?.die).toBeUndefined();
    expect(before.events).toHaveLength(1);
  });

  it('keeps one landing card and its result when movement dice are doubles', () => {
    const state = act(drawMusibah(true), 'a', { type: 'effect_roll' }, fixed(0.9));

    expect(state.turn).toBe(2);
    expect(state.lastCard).toEqual({
      cardId: 'rupiah-melemah', playerId: 'a', die: 6, outcome: 'Tetap di tempat. Bayar Rp100.000 ke Negara.',
    });
    expect(state.decks.takdir).toEqual(['main-dukun']);
    expect(state.events).toEqual([
      { id: 1, turn: 1, playerId: 'a', kind: 'card_drawn', cardId: 'rupiah-melemah' },
      { id: 2, turn: 1, playerId: 'a', kind: 'dice_rolled', context: 'card', values: [6], cardId: 'rupiah-melemah', outcome: 'Tetap di tempat. Bayar Rp100.000 ke Negara.' },
    ]);
  });

  it('journals a nested Takdir choice roll with the drawing player and original card', () => {
    let state = createGame(seeds, fixed(0));
    state.players[0].position = 9;
    state.decks.takdir = ['baru-pesanan'];
    state = act(state, 'a', { type: 'roll' }, fixed(0, 0.2));
    state = act(state, 'a', { type: 'confirm_dice' });
    state = act(state, 'a', { type: 'choose', optionId: 'risiko' });
    state = act(state, 'a', { type: 'effect_roll' }, fixed(0.9));

    expect(state.turn).toBe(2);
    expect(state.events?.at(-1)).toEqual({
      id: 2, turn: 1, playerId: 'a', kind: 'dice_rolled', context: 'card', values: [6], cardId: 'baru-pesanan', outcome: 'Pesanan besar selesai dibayar. Terima Rp1.000.000 dari Negara.',
    });
  });

  it('records one public draw before a shield decision and does not duplicate it on resolution', () => {
    let state = createGame(seeds, fixed(0));
    state.players[0].position = 4;
    state.players[0].hand = ['doa-orang-tua'];
    state.decks.musibah = ['baru-berkas'];
    state = act(state, 'a', { type: 'roll' }, fixed(0, 0.2));
    state = act(state, 'a', { type: 'confirm_dice' });

    expect(state.decision.kind).toBe('card');
    expect(state.events).toEqual([
      { id: 1, turn: 1, playerId: 'a', kind: 'card_drawn', cardId: 'baru-berkas' },
    ]);
    state = act(state, 'a', { type: 'shield_card', cardId: 'doa-orang-tua' });
    expect(state.events).toHaveLength(1);
    expect(state.turn).toBe(2);
  });

  it.each([
    { rng: 0.9, value: 6, outcome: 'Bebas dari Pengadilan. Terima Rp1.000.000.', cash: 11_000_000, jailed: false },
    { rng: 0.7, value: 5, outcome: 'Bebas dari Pengadilan. Terima Rp1.000.000.', cash: 11_000_000, jailed: false },
    { rng: 0.6, value: 4, outcome: 'Masuk Lapas. Bayar denda Rp1.500.000.', cash: 8_500_000, jailed: true },
    { rng: 0.4, value: 3, outcome: 'Masuk Lapas. Bayar denda Rp1.500.000.', cash: 8_500_000, jailed: true },
    { rng: 0.2, value: 2, outcome: 'Masuk Lapas. Separuh uang tunai disita: Rp5.000.000.', cash: 5_000_000, jailed: true },
    { rng: 0, value: 1, outcome: 'Masuk Lapas. Separuh uang tunai disita: Rp5.000.000.', cash: 5_000_000, jailed: true },
  ])('preserves court die $value and its ruling after the turn advances', ({ rng, value, outcome, cash, jailed }) => {
    let state = createGame(seeds, fixed(0));
    state.players[0].position = 27;
    state = act(state, 'a', { type: 'roll' }, fixed(0, 0.2));
    state = act(state, 'a', { type: 'confirm_dice' });
    state = act(state, 'a', { type: 'court_roll' }, fixed(rng));

    expect(state.turn).toBe(2);
    expect(state.dice).toEqual([]);
    expect(state.players[0]).toMatchObject({ cash, jailed, position: jailed ? 10 : 30 });
    expect(state.events).toEqual([
      { id: 1, turn: 1, playerId: 'a', kind: 'dice_rolled', context: 'court', values: [value], outcome },
    ]);
  });

  it.each([
    { attempts: 0, outcome: 'Belum mendapat dadu kembar. Tetap di Lapas.', jailed: true, cash: 10_000_000 },
    { attempts: 2, outcome: 'Percobaan ketiga gagal. Keluar dari Lapas dengan jaminan wajib Rp1.500.000.', jailed: false, cash: 8_500_000 },
  ])('preserves failed jail dice after $attempts earlier attempts and automatic advance', ({ attempts, outcome, jailed, cash }) => {
    const before = createGame(seeds, fixed(0));
    before.players[0].jailed = true;
    before.players[0].position = 10;
    before.players[0].jailAttempts = attempts;
    before.decision = { playerId: 'a', kind: 'jail', title: '', description: '', options: [{ id: 'roll', label: '', action: { type: 'jail_roll' } }] };
    const state = act(before, 'a', { type: 'jail_roll' }, fixed(0, 0.2));

    expect(state.turn).toBe(2);
    expect(state.dice).toEqual([]);
    expect(state.players[0]).toMatchObject({ cash, jailed });
    expect(state.events).toEqual([
      { id: 1, turn: 1, playerId: 'a', kind: 'dice_rolled', context: 'jail', values: [1, 2], outcome },
    ]);
  });

  it('records jail doubles and only the card from the landing tile', () => {
    const before = createGame(seeds, fixed(0));
    before.players[0].jailed = true;
    before.players[0].position = 10;
    before.decks.takdir = ['baru-fotokopi', 'main-dukun'];
    before.decision = { playerId: 'a', kind: 'jail', title: '', description: '', options: [{ id: 'roll', label: '', action: { type: 'jail_roll' } }] };
    const state = act(before, 'a', { type: 'jail_roll' }, fixed(0, 0));

    expect(state.players[0].jailed).toBe(false);
    expect(state.turn).toBe(2);
    expect(state.events).toEqual([
      { id: 1, turn: 1, playerId: 'a', kind: 'dice_rolled', context: 'jail', values: [1, 1], outcome: 'Dadu kembar. Keluar dari Lapas dan bergerak.' },
      { id: 2, turn: 1, playerId: 'a', kind: 'card_drawn', cardId: 'baru-fotokopi' },
    ]);
    expect(state.decks.takdir).toEqual(['main-dukun']);
  });

  it('keeps only the latest forty events without recycling event IDs', () => {
    let state = createGame(seeds, fixed(0));
    state.decks.takdir = ['baru-fotokopi'];
    for (let turn = 1; turn <= 45; turn += 1) {
      const player = state.players[state.turnIndex];
      player.position = 9;
      state = act(state, player.id, { type: 'roll' }, fixed(0, 0.2));
      state = act(state, player.id, { type: 'confirm_dice' });
    }

    expect(state.events).toHaveLength(40);
    expect(state.events?.map((event) => event.id)).toEqual(Array.from({ length: 40 }, (_, index) => index + 6));
    expect(state.events?.[0]).toEqual({ id: 6, turn: 6, playerId: 'b', kind: 'card_drawn', cardId: 'baru-fotokopi' });
    expect(state.events?.at(-1)).toEqual({ id: 45, turn: 45, playerId: 'a', kind: 'card_drawn', cardId: 'baru-fotokopi' });
  });

  it('projects the same public events to both players without exposing hands or deck order', () => {
    const before = drawMusibah();
    before.players[1].hand = ['pewaris'];
    before.decks.takdir = ['doa-orang-tua', 'main-dukun'];
    const state = act(before, 'a', { type: 'effect_roll' }, fixed(0.9));
    const actorView = getGameView(state, 'a');
    const otherView = getGameView(state, 'b');

    expect(otherView.events).toEqual([
      { id: 1, turn: 1, playerId: 'a', kind: 'card_drawn', cardId: 'rupiah-melemah' },
      { id: 2, turn: 1, playerId: 'a', kind: 'dice_rolled', context: 'card', values: [6], cardId: 'rupiah-melemah', outcome: 'Tetap di tempat. Bayar Rp100.000 ke Negara.' },
    ]);
    expect(actorView.events).toEqual(otherView.events);
    expect(actorView.ownHand).toEqual([]);
    expect(otherView.ownHand).toEqual(['pewaris']);
    expect(otherView.players.every((player) => !('hand' in player))).toBe(true);
    for (const privateKey of ['decks', 'discards', 'stopDecks', 'queue', 'pendingContext', 'activeCardId']) {
      expect(otherView).not.toHaveProperty(privateKey);
    }
    const rolled = otherView.events?.[1];
    expect(rolled?.kind).toBe('dice_rolled');
    if (rolled?.kind === 'dice_rolled') rolled.values[0] = 1;
    otherView.events?.splice(0, 1);
    expect(getGameView(state, 'b').events).toEqual(actorView.events);
  });

  it('supports old snapshots without a journal and initializes it only in the returned mutation', () => {
    const before = drawMusibah();
    delete before.events;
    expect(getGameView(before, 'b').events).toEqual([]);
    const state = act(before, 'a', { type: 'effect_roll' }, fixed(0.9));

    expect(state.events).toEqual([
      { id: 1, turn: 1, playerId: 'a', kind: 'dice_rolled', context: 'card', values: [6], cardId: 'rupiah-melemah', outcome: 'Tetap di tempat. Bayar Rp100.000 ke Negara.' },
    ]);
    expect(before).not.toHaveProperty('events');
  });

  it('does not append feedback or mutate the snapshot for rejected or replayed actions', () => {
    const before = drawMusibah();
    const original = structuredClone(before);
    expect(() => act(before, 'b', { type: 'effect_roll' })).toThrow('Bukan giliran');
    expect(() => act(before, 'a', { type: 'effect_roll', value: 6 })).toThrow('Aksi tidak tersedia');
    expect(before).toEqual(original);

    const state = act(before, 'a', { type: 'effect_roll' }, fixed(0.9));
    const completed = structuredClone(state);
    expect(() => act(state, 'a', { type: 'effect_roll' })).toThrow('Bukan giliran');
    expect(state).toEqual(completed);
    expect(before).toEqual(original);
    expect(state.events).toHaveLength(2);
  });
});
