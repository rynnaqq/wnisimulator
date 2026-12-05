import { HISTORY_QUESTIONS, HISTORY_SOURCES } from './history-questions.ts';
import type { GameState, JailQuizResult, JailQuizView } from './types.ts';

export const JAIL_QUIZ_SECONDS = 10;
export const JAIL_QUIZ_ATTEMPTS = 3;
export const JAIL_QUIZ_BAIL = 1_500_000;

const randomIndex = (length: number, rng: () => number) => Math.floor(Math.max(0, Math.min(.999999999, rng())) * length);

export function startJailQuiz(state: GameState, rng: () => number, now: number): void {
  const player = state.players[state.turnIndex];
  if (!player.jailed || state.jailQuiz || state.decision.kind !== 'jail') throw new Error('Kuis Lapas belum tersedia.');
  if (!Number.isSafeInteger(now) || now < 0) throw new Error('Waktu kuis tidak valid.');
  const history = state.jailQuizSeen ??= {};
  const seen = new Set(history[player.id] ?? []);
  let pool = HISTORY_QUESTIONS.filter(question => !seen.has(question.id));
  if (!pool.length) { history[player.id] = []; pool = [...HISTORY_QUESTIONS]; }
  const question = pool[randomIndex(pool.length, rng)];
  history[player.id] = [...(history[player.id] ?? []), question.id];
  const order = [0, 1, 2, 3];
  for (let index = order.length - 1; index > 0; index--) {
    const other = randomIndex(index + 1, rng);
    [order[index], order[other]] = [order[other], order[index]];
  }
  const id = `jq:${state.turn.toString(36)}:${(state.version + 1).toString(36)}:${player.id}`;
  state.jailQuiz = { id, playerId: player.id, questionId: question.id, order, startedAt: now, expiresAt: now + JAIL_QUIZ_SECONDS * 1000 };
  // Preserve another player's result, including snapshots from the singleton format.
  if (state.jailQuizResult && state.jailQuizResult.playerId !== player.id) (state.jailQuizResults ??= {})[state.jailQuizResult.playerId] = state.jailQuizResult;
  delete state.jailQuizResults?.[player.id];
  delete state.jailQuizResult;
  state.decision = {
    playerId: player.id, kind: 'quiz', title: 'Kuis sejarah Indonesia', description: question.prompt,
    options: order.map((answer, index) => ({ id: `${id}:${index}`, label: question.options[answer], action: { type: 'jail_quiz_answer', optionId: `${id}:${index}` }, tone: 'primary' })),
  };
}

export function jailQuizExpired(state: GameState, now: number): boolean {
  return state.status === 'playing' && state.decision.kind === 'quiz' && state.jailQuiz?.playerId === state.players[state.turnIndex].id && now >= state.jailQuiz.expiresAt;
}

/** Validation uses the private shuffled mapping, never a client-provided answer index. */
export function resolveJailQuiz(state: GameState, optionId: string | undefined, timedOut: boolean): JailQuizResult {
  const challenge = state.jailQuiz;
  if (!challenge) throw new Error('Soal Lapas sudah tidak aktif.');
  const player = state.players.find(entry => entry.id === challenge.playerId)!;
  const question = HISTORY_QUESTIONS.find(entry => entry.id === challenge.questionId);
  if (!question) throw new Error('Soal Lapas tidak ditemukan.');
  const selected = challenge.order.findIndex((_answer, index) => `${challenge.id}:${index}` === optionId);
  if (!timedOut && selected < 0) throw new Error('Pilihan soal tidak valid.');
  const correct = !timedOut && challenge.order[selected] === question.answerIndex;
  const attemptsUsed = player.jailAttempts + 1;
  if (!correct) player.jailAttempts = attemptsUsed;
  const exhausted = !correct && attemptsUsed >= JAIL_QUIZ_ATTEMPTS;
  const result: JailQuizResult = {
    id: challenge.id, playerId: player.id, outcome: correct ? 'correct' : timedOut ? 'timeout' : 'wrong', attemptsUsed,
    correctAnswer: question.options[question.answerIndex], source: { ...HISTORY_SOURCES[question.sourceId] }, exhausted,
    penalty: exhausted ? JAIL_QUIZ_BAIL : 0,
  };
  delete state.jailQuiz;
  state.jailQuizResult = result;
  (state.jailQuizResults ??= {})[player.id] = result;
  return result;
}

export function jailQuizView(state: GameState, viewerId: string, now: number): JailQuizView | undefined {
  const challenge = state.jailQuiz;
  if (!challenge || state.status !== 'playing' || challenge.playerId !== viewerId || state.decision.kind !== 'quiz' || state.decision.playerId !== viewerId) return;
  const question = HISTORY_QUESTIONS.find(entry => entry.id === challenge.questionId);
  if (!question) return;
  const player = state.players.find(entry => entry.id === viewerId)!;
  return {
    id: challenge.id, playerId: viewerId, question: question.prompt,
    options: challenge.order.map((answer, index) => ({ id: `${challenge.id}:${index}`, label: question.options[answer] })),
    attempt: player.jailAttempts + 1, maxAttempts: JAIL_QUIZ_ATTEMPTS, timeLimitSeconds: JAIL_QUIZ_SECONDS,
    expiresAt: challenge.expiresAt, serverNow: now,
  };
}
