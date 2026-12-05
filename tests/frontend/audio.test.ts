import { describe, expect, it } from 'vitest';
import type { GameFeedbackEvent, GameView } from '../../packages/game/src/types';
import { createGameAudioController } from '../../apps/web/src/audio';
import { createGameAudioTracker } from '../../apps/web/src/useGameAudio';

class FakeParam {
  values: number[] = [];
  exponentialValues: number[] = [];
  cancelScheduledValues() {}
  setValueAtTime(value: number) { this.values.push(value); return this; }
  exponentialRampToValueAtTime(value: number) { this.exponentialValues.push(value); return this; }
}

class FakeGain {
  gain = new FakeParam();
  connect() { return {} as AudioNode; }
  disconnect() {}
}

class FakeOscillator {
  type: OscillatorType = 'sine';
  frequency = new FakeParam();
  onended: (() => void) | null = null;
  starts: number[] = [];
  stops: number[] = [];
  connect() { return {} as AudioNode; }
  disconnect() {}
  start(time = 0) { this.starts.push(time); }
  stop(time = 0) { this.stops.push(time); }
}

class FakeAudioContext {
  currentTime = 4;
  destination = {} as AudioDestinationNode;
  state: AudioContextState = 'suspended';
  gains: FakeGain[] = [];
  oscillators: FakeOscillator[] = [];
  createGain() { const gain = new FakeGain(); this.gains.push(gain); return gain as unknown as GainNode; }
  createOscillator() { const oscillator = new FakeOscillator(); this.oscillators.push(oscillator); return oscillator as unknown as OscillatorNode; }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
}

class FakeEvents {
  private listeners = new Map<string, Set<EventListener>>();
  addEventListener(type: string, listener: EventListenerOrEventListenerObject | null) {
    if (typeof listener !== 'function') return;
    const listeners = this.listeners.get(type) ?? new Set<EventListener>();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null) {
    if (typeof listener === 'function') this.listeners.get(type)?.delete(listener);
  }
  dispatch(type: string, trusted: boolean) {
    for (const listener of this.listeners.get(type) ?? []) listener({ isTrusted: trusted } as Event);
  }
}

function audioFixture() {
  const events = new FakeEvents();
  const page = new FakeEvents() as FakeEvents & { visibilityState: DocumentVisibilityState };
  page.visibilityState = 'visible';
  const contexts: FakeAudioContext[] = [];
  const controller = createGameAudioController({
    window: events as unknown as Window,
    document: page as unknown as Document,
    createContext: () => { const context = new FakeAudioContext(); contexts.push(context); return context as unknown as AudioContext; },
    random: () => 0.5,
  });
  return { controller, contexts, events, page };
}

describe('game audio bus', () => {
  it('creates one context only after a trusted gesture and reuses it', () => {
    const { controller, contexts, events } = audioFixture();
    controller.configure({ muted: false, volume: 0.55, active: true });
    controller.play('dice-roll');
    events.dispatch('pointerdown', false);
    controller.play('dice-roll');
    expect(contexts).toHaveLength(0);

    events.dispatch('pointerdown', true);
    controller.play('dice-roll');
    events.dispatch('keydown', true);
    controller.play('money');

    expect(contexts).toHaveLength(1);
    expect(contexts[0].oscillators).toHaveLength(5);
    expect(contexts[0].gains[0].gain.values.at(-1)).toBeCloseTo(0.55 ** 2 * 0.35);
    controller.dispose();
  });

  it('uses bounded envelopes and immediately silences active voices on mute', () => {
    const { controller, contexts, events } = audioFixture();
    controller.configure({ muted: false, volume: 1, active: true });
    events.dispatch('pointerdown', true);
    controller.play('game-win');
    const context = contexts[0];
    const voices = context.oscillators;
    const voiceGains = context.gains.slice(1);

    expect(context.gains[0].gain.values.at(-1)).toBeLessThanOrEqual(0.35);
    expect(voiceGains.flatMap(gain => gain.gain.exponentialValues).every(value => value <= 0.22)).toBe(true);
    controller.configure({ muted: true, volume: 1, active: true });
    expect(voices.every(source => source.stops.length >= 2)).toBe(true);
    controller.play('dice-roll');
    expect(context.oscillators).toHaveLength(3);
    controller.dispose();
  });

  it('caps overlapping oscillator voices instead of growing without bound', () => {
    const { controller, contexts, events } = audioFixture();
    controller.configure({ muted: false, volume: 0.8, active: true });
    events.dispatch('pointerdown', true);
    for (let index = 0; index < 8; index += 1) controller.play('game-win');
    const sources = contexts[0].oscillators;
    // Every source receives one scheduled stop; evicted sources receive a second,
    // immediate stop. At most twelve remain owned by the bus.
    expect(sources.filter(source => source.stops.length === 1)).toHaveLength(12);
    expect(sources.filter(source => source.stops.length > 1).length).toBeGreaterThan(0);
    controller.dispose();
  });

  it('stays silent after returning to a visible page until another trusted gesture', () => {
    const { controller, contexts, events, page } = audioFixture();
    controller.configure({ muted: false, volume: 0.8, active: true });
    events.dispatch('pointerdown', true);
    controller.play('money');
    const context = contexts[0];
    expect(context.oscillators).toHaveLength(2);

    page.visibilityState = 'hidden';
    page.dispatch('visibilitychange', true);
    page.visibilityState = 'visible';
    page.dispatch('visibilitychange', true);
    controller.play('money');
    expect(context.oscillators).toHaveLength(2);

    events.dispatch('keydown', true);
    controller.play('money');
    expect(context.oscillators).toHaveLength(4);
    controller.dispose();
  });

  it('allows a settings preview while gameplay is inactive, but still respects mute', () => {
    const { controller, contexts, events } = audioFixture();
    controller.configure({ muted: false, volume: 0.7, active: false });
    events.dispatch('pointerdown', true);
    controller.play('your-turn');
    controller.preview();
    expect(contexts[0].oscillators).toHaveLength(2);
    controller.configure({ muted: true, volume: 0.7, active: false });
    controller.preview();
    expect(contexts[0].oscillators).toHaveLength(2);
    controller.dispose();
  });
});

const event = (id: number, kind: GameFeedbackEvent['kind']): GameFeedbackEvent => kind === 'card_drawn'
  ? { id, turn: id, playerId: 'other', kind, cardId: `card-${id}` }
  : { id, turn: id, playerId: 'other', kind, context: 'court', values: [id % 6 + 1] };

function game(overrides: Partial<GameView> = {}): GameView {
  return {
    matchId: 'match-a', ruleset: 'test', version: 1, status: 'playing',
    players: [
      { id: 'me', name: 'Me', character: 0, cash: 10, position: 0, laps: 0, status: 'active', jailed: false, jailAttempts: 0, bekasiReturn: null, skipTurns: 0, handCount: 0 },
      { id: 'other', name: 'Other', character: 1, cash: 10, position: 0, laps: 0, status: 'active', jailed: false, jailAttempts: 0, bekasiReturn: null, skipTurns: 0, handCount: 0 },
    ],
    turnIndex: 1, turn: 1, round: 1, stateCash: 0, properties: {}, stopActive: false, direction: 1,
    reverseTurns: 0, buildBanTurns: 0, dice: [2, 3],
    decision: { kind: 'dice', playerId: 'other', title: '', description: '', options: [] },
    log: [{ id: 1, turn: 1, kind: 'money', text: 'old payment' }],
    events: [event(1, 'dice_rolled')], lastCard: null, debt: null, winnerId: null, eliminated: [], ownHand: [],
    ...overrides,
  };
}

describe('game audio event tracking', () => {
  it('ignores the initial snapshot and deduplicates scoped journal events', () => {
    const tracker = createGameAudioTracker();
    const initial = game();
    expect(tracker.update({ game: initial, roomCode: 'ROOM', myPlayerId: 'me', active: true })).toEqual([]);
    expect(tracker.update({ game: initial, roomCode: 'ROOM', myPlayerId: 'me', active: true })).toEqual([]);

    const changed = game({
      version: 2,
      turn: 2,
      dice: [],
      decision: { kind: 'roll', playerId: 'me', title: '', description: '', options: [] },
      events: [event(1, 'dice_rolled'), event(2, 'card_drawn')],
      log: [initial.log[0], { id: 2, turn: 2, kind: 'money', text: 'real public payment' }],
    });
    expect(tracker.update({ game: changed, roomCode: 'ROOM', myPlayerId: 'me', active: true }))
      .toEqual(['card-draw', 'money', 'your-turn']);
    expect(tracker.update({ game: changed, roomCode: 'ROOM', myPlayerId: 'me', active: true })).toEqual([]);
  });

  it('consumes background deltas silently and does not replay them on return', () => {
    const tracker = createGameAudioTracker();
    tracker.update({ game: game(), roomCode: 'ROOM', myPlayerId: 'me', active: true });
    const background = game({ version: 2, events: [event(1, 'dice_rolled'), event(2, 'card_drawn')] });
    expect(tracker.update({ game: background, roomCode: 'ROOM', myPlayerId: 'me', active: false })).toEqual([]);
    expect(tracker.update({ game: background, roomCode: 'ROOM', myPlayerId: 'me', active: true })).toEqual([]);
  });

  it('plays a single win cue for a real playing-to-finished transition', () => {
    const tracker = createGameAudioTracker();
    tracker.update({ game: game(), roomCode: 'ROOM', myPlayerId: 'me', active: true });
    const finished = game({ version: 2, status: 'finished', winnerId: 'me', events: [event(1, 'dice_rolled'), event(2, 'card_drawn')] });
    expect(tracker.update({ game: finished, roomCode: 'ROOM', myPlayerId: 'me', active: true })).toEqual(['game-win']);
    expect(tracker.update({ game: finished, roomCode: 'ROOM', myPlayerId: 'me', active: true })).toEqual([]);
  });

  it('treats a changed match scope as a fresh snapshot, not new activity', () => {
    const tracker = createGameAudioTracker();
    tracker.update({ game: game(), roomCode: 'ROOM', myPlayerId: 'me', active: true });
    const replacement = game({ matchId: 'match-b', version: 1, events: [event(8, 'card_drawn')] });
    expect(tracker.update({ game: replacement, roomCode: 'ROOM', myPlayerId: 'me', active: true })).toEqual([]);
  });
});
