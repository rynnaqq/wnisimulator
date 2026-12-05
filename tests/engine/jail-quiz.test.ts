import { describe, expect, it } from 'vitest';
import { applyAdminAbuseAction, applyGameAction, createGame as createFreshGame, getGameView, resumeGameFlow } from '../../packages/game/src/index.ts';
import { HISTORY_QUESTIONS, HISTORY_SOURCES } from '../../packages/game/src/history-questions.ts';
import { chooseBotAction } from '../../packages/game/src/bots.ts';
import type { GameState } from '../../packages/game/src/types.ts';

const seeds = [{ id: 'a', name: 'Ani', character: 0 }, { id: 'b', name: 'Budi', character: 1 }, { id: 'c', name: 'Citra', character: 2 }];
const NOW = 1_792_600_000_000;
// Preserve the original Rp10m jail arithmetic while fresh-match funds are tested
// separately.
const createGame = (...args: Parameters<typeof createFreshGame>) => {
  const state = createFreshGame(...args);
  state.players.forEach((player) => { player.cash = 10_000_000; });
  return state;
};

function imprisoned() {
  const state = createGame(seeds, () => .4);
  state.players[0].position = 30;
  state.players[1].skipTurns = 1;
  state.players[2].skipTurns = 1;
  state.decision = { playerId: 'a', kind: 'court', title: 'Pengadilan', description: '', options: [{ id: 'court', label: '', action: { type: 'court_roll' } }] };
  return applyGameAction(state, 'a', { type: 'court_roll' }, () => .4, NOW);
}

const start = (state = imprisoned(), now = NOW, rng = () => 0) => applyGameAction(state, 'a', { type: 'jail_quiz_start' }, rng, now);
function answer(state: GameState, correct: boolean, now = NOW + 1_000) {
  const question = HISTORY_QUESTIONS.find(question => question.id === state.jailQuiz!.questionId)!;
  const option = state.decision.options.find(option => (option.label === question.options[question.answerIndex]) === correct)!;
  return applyGameAction(state, 'a', option.action, () => 0, now);
}

describe('history quiz to escape court imprisonment', () => {
  it('offers a quiz with three chances instead of rolling or buying an immediate release', () => {
    const state = imprisoned();
    expect(state.players[0]).toMatchObject({ jailed: true, jailAttempts: 0, position: 10 });
    expect(state.decision).toMatchObject({ kind: 'jail', playerId: 'a' });
    expect(state.decision.options.map(option => option.action.type)).toEqual(['jail_quiz_start']);
    expect(state.decision.description).toMatch(/3.*10 detik/);
  });

  it('starts the persisted ten-second clock only when the player starts a question', () => {
    const ready = imprisoned();
    expect(ready.jailQuiz).toBeUndefined();
    const state = applyGameAction(ready, 'a', { type: 'jail_quiz_start' }, () => 0, NOW);
    expect(state.jailQuiz).toMatchObject({ playerId: 'a', startedAt: NOW, expiresAt: NOW + 10_000 });
    expect(state.decision.kind).toBe('quiz');
    expect(state.decision.options).toHaveLength(4);
    expect(state.decision.options.every(option => option.action.type === 'jail_quiz_answer')).toBe(true);
    expect(resumeGameFlow(state, () => 0, NOW + 9_999)).toBe(state);
    const own = getGameView(state, 'a', { now: NOW + 1_000 });
    expect(own.jailQuiz).toMatchObject({ attempt: 1, maxAttempts: 3, expiresAt: NOW + 10_000, serverNow: NOW + 1_000 });
    expect(own.jailQuiz?.question.length).toBeGreaterThan(5);
    expect(getGameView(state, 'b', { now: NOW + 1_000 }).jailQuiz).toBeUndefined();
  });

  it('releases immediately after a correct answer, allowing movement in the same turn without a salary or card', () => {
    const state = start();
    const next = answer(state, true, NOW + 9_999);
    expect(next).toMatchObject({ turn: 4, turnIndex: 0, decision: { kind: 'roll', playerId: 'a' }, jailQuizResult: { outcome: 'correct', exhausted: false, penalty: 0 } });
    expect(next.players[0]).toMatchObject({ jailed: false, jailAttempts: 0, position: 10, laps: 0, cash: 8_500_000 });
    expect(next.jailQuiz).toBeUndefined();
    expect(next.events).toEqual(state.events);
    expect(getGameView(next, 'a').jailQuizResult?.correctAnswer).toBe('Maritim');
    expect(getGameView(next, 'b').jailQuizResult).toBeUndefined();
  });

  it('uses a chance for a wrong answer, waits before timing the next, and does not repeat a question', () => {
    const state = start();
    const next = answer(state, false);
    expect(next).toMatchObject({ turn: 4, decision: { kind: 'jail' }, jailQuizResult: { outcome: 'wrong', attemptsUsed: 1, penalty: 0 } });
    expect(next.players[0].jailAttempts).toBe(1);
    expect(next.jailQuiz).toBeUndefined();
    expect(resumeGameFlow(next, () => 0, NOW + 90_000)).toBe(next);
    const retry = start(next, NOW + 90_000);
    expect(retry.jailQuiz?.questionId).not.toBe(state.jailQuiz?.questionId);
    expect(retry.jailQuiz?.expiresAt).toBe(NOW + 100_000);
    expect(retry.jailQuizResult).toBeUndefined();
    expect(getGameView(retry, 'a').jailQuiz?.attempt).toBe(2);
  });

  it('requires the confirmed bail after three wrong answers and finishes the turn once', () => {
    let state = imprisoned();
    for (let attempt = 0; attempt < 3; attempt++) state = answer(start(state, NOW + attempt * 2_000), false, NOW + attempt * 2_000 + 500);
    expect(state.players[0]).toMatchObject({ cash: 7_000_000, jailed: false, jailAttempts: 0 });
    expect(state).toMatchObject({ turn: 5, turnIndex: 1, stateCash: 3_000_000, decision: { kind: 'roll', playerId: 'b' }, jailQuizResult: { exhausted: true, attemptsUsed: 3, penalty: 1_500_000 } });
    expect(state.jailQuiz).toBeUndefined();
    expect(resumeGameFlow(state)).toBe(state);
  });

  it('counts a timeout exactly at ten seconds once and rejects an answer submitted at that boundary', () => {
    const state = start();
    const expired = resumeGameFlow(state, () => 0, NOW + 10_000);
    expect(expired.players[0].jailAttempts).toBe(1);
    expect(expired.jailQuizResult).toMatchObject({ outcome: 'timeout', attemptsUsed: 1 });
    expect(resumeGameFlow(expired, () => 0, NOW + 20_000)).toBe(expired);
    expect(answer(state, true, NOW + 10_000)).toEqual(expired);
    expect(state.players[0].jailAttempts).toBe(0);
    expect(state.jailQuiz?.expiresAt).toBe(NOW + 10_000);
  });

  it('preserves a private final result across the next player question and reconnect', () => {
    let state = imprisoned();
    state.players[1].jailed = true;
    state.players[1].position = 10;
    for (let attempt = 0; attempt < 3; attempt++) state = answer(start(state, NOW + attempt * 2_000), false, NOW + attempt * 2_000 + 500);
    const result = getGameView(state, 'a').jailQuizResult!;
    expect(result).toMatchObject({ exhausted: true, penalty: 1_500_000 });
    state = applyGameAction(state, 'b', { type: 'jail_quiz_start' }, () => 0, NOW + 6_000);
    state = structuredClone(state);
    expect(getGameView(state, 'a', { now: NOW + 7_000 }).jailQuizResult).toEqual(result);
    expect(getGameView(state, 'a').jailQuiz).toBeUndefined();
    expect(getGameView(state, 'b').jailQuizResult).toBeUndefined();
    expect(getGameView(state, 'c').jailQuizResult).toBeUndefined();
    expect(getGameView(state, 'a')).not.toHaveProperty('jailQuizResults');
    const expired = resumeGameFlow(state, () => 0, NOW + 16_000);
    expect(getGameView(expired, 'a').jailQuizResult).toEqual(result);
    expect(getGameView(expired, 'b').jailQuizResult).toMatchObject({ playerId: 'b', outcome: 'timeout' });
    const resigned = applyGameAction(expired, 'a', { type: 'resign' }, () => 0, NOW + 16_100);
    expect(getGameView(resigned, 'a').jailQuizResult).toBeUndefined();
  });

  it('does not let a timeout hint or another player shorten the server clock', () => {
    const state = start();
    expect(applyGameAction(state, 'a', { type: 'jail_quiz_timeout', optionId: state.jailQuiz!.id }, () => 0, NOW + 9_999)).toBe(state);
    expect(() => applyGameAction(state, 'b', { type: 'jail_quiz_timeout', optionId: state.jailQuiz!.id }, () => 0, NOW + 10_000)).toThrow('Bukan giliran');
    expect(() => applyGameAction(state, 'a', { type: 'jail_quiz_timeout', optionId: 'old-question' }, () => 0, NOW)).toThrow('sudah tidak aktif');
    const next = applyGameAction(state, 'a', { type: 'jail_quiz_timeout', optionId: state.jailQuiz!.id }, () => 0, NOW + 10_000);
    expect(next.players[0].jailAttempts).toBe(1);
  });

  it('does not reset the saved deadline or consume randomness when restoring a pending question', () => {
    const state = structuredClone(start());
    const restored = resumeGameFlow(state, () => { throw new Error('No reroll on resume'); }, NOW + 8_000);
    expect(restored).toBe(state);
    expect(getGameView(restored, 'a', { now: NOW + 8_000 }).jailQuiz).toMatchObject({ expiresAt: NOW + 10_000, serverNow: NOW + 8_000 });
  });

  it('charges the same bail after three timeouts', () => {
    let state = imprisoned();
    for (let attempt = 0; attempt < 3; attempt++) {
      state = start(state, NOW + attempt * 12_000);
      state = resumeGameFlow(state, () => 0, NOW + attempt * 12_000 + 10_000);
    }
    expect(state.players[0]).toMatchObject({ cash: 7_000_000, jailed: false });
    expect(state.jailQuizResult).toMatchObject({ outcome: 'timeout', exhausted: true, penalty: 1_500_000 });
    expect(state.turn).toBe(5);
  });

  it('uses normal liquidation for an unaffordable third failure instead of bypassing the bail', () => {
    let state = imprisoned();
    state.players[0].cash = 100_000;
    state.properties.aceh.ownerId = 'a';
    for (let attempt = 0; attempt < 3; attempt++) state = answer(start(state, NOW + attempt * 2_000), false, NOW + attempt * 2_000 + 500);
    expect(state).toMatchObject({ turn: 4, debt: { playerId: 'a', amount: 1_500_000 }, decision: { kind: 'liquidate' } });
    expect(state.players[0].jailed).toBe(false);
    expect(state.jailQuiz).toBeUndefined();
    expect(state.decision.options.some(option => option.action.type === 'roll')).toBe(false);
    state = applyGameAction(state, 'a', { type: 'bankrupt' }, () => 0, NOW + 9_000);
    expect(state.turnIndex).toBe(1);
  });

  it('rejects a stale answer after a new question starts and hides all private mappings', () => {
    const state = start();
    const next = start(answer(state, false), NOW + 2_000);
    expect(() => applyGameAction(next, 'a', state.decision.options[0].action, () => 0, NOW + 2_500)).toThrow('Aksi tidak tersedia');
    for (const id of ['a', 'b', 'c']) {
      const view = getGameView(next, id, { now: NOW + 2_500 });
      expect(view).not.toHaveProperty('jailQuizSeen');
      expect(view.jailQuiz ?? {}).not.toHaveProperty('order');
      expect(view.jailQuiz ?? {}).not.toHaveProperty('questionId');
      expect(JSON.stringify(view)).not.toContain('answerIndex');
      if (id !== 'a') {
        expect(view.jailQuiz).toBeUndefined();
        expect(view.decision.options).toEqual([]);
        expect(view.decision.description).not.toBe(next.decision.description);
      }
    }
  });

  it('cancels an active quiz after secret admin release without leaving a late timeout or notification', () => {
    let state = start();
    state = applyAdminAbuseAction(state, 'a', { type: 'toggle', enabled: true });
    const beforeEvents = state.events;
    state = applyAdminAbuseAction(state, 'a', { type: 'release_jail', playerId: 'a' });
    expect(state.jailQuiz).toBeUndefined();
    expect(state.jailQuizResult).toBeUndefined();
    expect(state.decision.kind).toBe('roll');
    expect(state.events).toEqual(beforeEvents);
    expect(resumeGameFlow(state, () => 0, NOW + 90_000)).toBe(state);
    expect(JSON.stringify(getGameView(state, 'b'))).not.toContain('Admin Abuse');
  });

  it('clears the deadline when the challenged player resigns', () => {
    const state = applyGameAction(start(), 'a', { type: 'resign' }, () => 0, NOW + 500);
    expect(state.jailQuiz).toBeUndefined();
    expect(state.players[0].status).toBe('bankrupt');
    expect(resumeGameFlow(state, () => 0, NOW + 90_000)).toBe(state);
  });

  it('migrates a saved dice-era jail menu without starting a timer or consuming randomness', () => {
    const state = imprisoned();
    state.decision.options = [{ id: 'old-jail', label: '', action: { type: 'jail_roll' } }];
    const next = resumeGameFlow(state, () => { throw new Error('Do not choose before start'); }, NOW);
    expect(next.version).toBe(state.version + 1);
    expect(next.decision.options.map(option => option.action.type)).toEqual(['jail_quiz_start']);
    expect(next.jailQuiz).toBeUndefined();
    expect(resumeGameFlow(next, () => 0, NOW)).toBe(next);
  });

  it('offers no direct dice or payment escape in the new court-jail flow', () => {
    for (const type of ['jail_roll', 'jail_pay']) expect(() => applyGameAction(imprisoned(), 'a', { type }, () => 0, NOW)).toThrow('Aksi tidak tersedia');
  });

  it('gives bots the same legal choices and lets them guess without the answer key', () => {
    const state = start();
    const view = getGameView(state, 'a', { now: NOW + 500 });
    const guesses = [0, .25, .5, .999].map(value => chooseBotAction(view, 'a', () => value));
    expect(guesses).toEqual(state.decision.options.map(option => option.action));
    expect(new Set(guesses.map(action => action?.optionId)).size).toBe(4);
  });

  it('uses the entire fifty-question pool before repeating for one player', () => {
    let state = imprisoned();
    const ids: string[] = [];
    for (let index = 0; index < 51; index++) {
      state.players[0].jailed = true;
      state.players[0].jailAttempts = 0;
      state.decision = { kind: 'jail', playerId: 'a', title: '', description: '', options: [{ id: 'start', label: '', action: { type: 'jail_quiz_start' } }] };
      state = start(state, NOW + index * 1_000, () => (index * .37) % 1);
      ids.push(state.jailQuiz!.questionId);
      state = answer(state, true, NOW + index * 1_000 + 100);
    }
    expect(new Set(ids.slice(0, 50)).size).toBe(50);
    expect(ids.slice(0, 50)).toContain(ids[50]);
  });

  it('keeps questions short, choices unique, and all fifty answers tied to primary sources', () => {
    expect(HISTORY_QUESTIONS).toHaveLength(50);
    expect(new Set(HISTORY_QUESTIONS.map(question => question.id)).size).toBe(50);
    expect(new Set(HISTORY_QUESTIONS.map(question => question.prompt)).size).toBe(50);
    for (const question of HISTORY_QUESTIONS) {
      expect(question.prompt.length).toBeLessThanOrEqual(90);
      expect(question.options).toHaveLength(4);
      expect(new Set(question.options).size).toBe(4);
      expect(question.options.every(option => option.length <= 45)).toBe(true);
      expect(question.answerIndex).toBeGreaterThanOrEqual(0);
      expect(question.answerIndex).toBeLessThan(4);
      expect(new URL(HISTORY_SOURCES[question.sourceId].url).protocol).toBe('https:');
    }
    expect(HISTORY_QUESTIONS.find(question => question.id === 'hist_035')?.options[0]).toBe('17 Agustus 1945');
  });
});
