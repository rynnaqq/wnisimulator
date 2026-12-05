import { test, expect } from '@playwright/test';
import { applyGameAction, createGame, getGameView } from '../../packages/game/src/index';
import { HISTORY_QUESTIONS } from '../../packages/game/src/history-questions';
import type { GameAction, GameState } from '../../packages/game/src/types';
import type { CloudCommand } from '../../packages/cloud/src/types';
import type { RoomView } from '../../packages/protocol/src/index';
import { displayUsernames, ids, mockSupabase } from './harness';
import { loginFeedback } from './feedback-fixture';

const START_TIME = 1_792_600_000_000;

function jailFixture() {
  let now = START_TIME;
  let revision = 10;
  let game = createGame(ids.map((id, index) => ({ id, name: displayUsernames[index], character: index })), () => .5);
  const actions: GameAction[] = [];
  const rng = () => 0;
  game.players[0].jailed = true;
  game.players[0].jailAttempts = 0;
  game.players[0].position = 10;
  game.decision = {
    playerId: ids[0], kind: 'jail', title: 'Uji sejarah untuk bebas', description: 'Jawab benar untuk bebas dari Lapas.',
    options: [{ id: 'jail-quiz-start', label: 'Mulai soal', action: { type: 'jail_quiz_start' }, tone: 'primary' }],
  };
  const room = (actor: string): RoomView => ({
    code: 'POP234', hostId: ids[0], myPlayerId: actor, status: game.status, revision,
    players: ids.map((id, index) => ({ id, name: displayUsernames[index], character: index, ready: true, connected: true })),
    game: getGameView(game, actor, { now }),
  });
  return {
    get game() { return game; },
    actions,
    advance(milliseconds: number) { now += milliseconds; },
    nextPlayerStartsQuestion() {
      const player = game.players[game.turnIndex];
      player.jailed = true;
      player.position = 10;
      game.decision = { playerId: player.id, kind: 'jail', title: '', description: '', options: [{ id: 'start', label: '', action: { type: 'jail_quiz_start' } }] };
      game = applyGameAction(game, player.id, { type: 'jail_quiz_start' }, rng, now);
      revision += 1;
    },
    execute: async (actor: string, command: CloudCommand) => {
      if (command.event === 'game:action') {
        const payload = command.payload as { version: number; action: GameAction };
        if (payload.version !== game.version) return { ok: false, error: 'Versi kedaluwarsa.', room: room(actor) };
        actions.push(payload.action);
        game = applyGameAction(game, actor, payload.action, rng, now);
        revision += 1;
      }
      return { ok: true, room: room(actor) };
    },
  };
}

function answerFor(state: GameState, correct: boolean) {
  const challenge = state.jailQuiz!;
  const question = HISTORY_QUESTIONS.find(entry => entry.id === challenge.questionId)!;
  const position = challenge.order.findIndex(answer => correct ? answer === question.answerIndex : answer !== question.answerIndex);
  return state.decision.options[position].id;
}

test('mobile quiz keeps four choices and timer visible, focuses the first answer, and releases on a correct answer', async ({ context, page }) => {
  const fixture = jailFixture();
  await mockSupabase(context, fixture.execute);
  await page.setViewportSize({ width: 360, height: 740 });
  await loginFeedback(page);

  const ready = page.getByTestId('jail-quiz-ready');
  await expect(ready).toBeVisible();
  await expect(ready).toContainText('10 detik per soal');
  await ready.getByRole('button', { name: 'Mulai soal', exact: true }).click();

  const active = page.getByTestId('jail-quiz-active');
  const answers = active.getByRole('button');
  await expect(active).toBeVisible();
  await expect(answers).toHaveCount(4);
  await expect(page.getByTestId('jail-quiz-seconds')).toHaveText(/10/);
  await expect(answers.first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(active).toBeVisible();
  expect(await active.evaluate(element => {
    const rect = element.closest('dialog')!.getBoundingClientRect();
    return rect.top >= 0 && rect.bottom <= innerHeight && rect.left >= 0 && rect.right <= innerWidth;
  })).toBe(true);

  await active.locator(`[data-option-id="${answerFor(fixture.game, true)}"]`).click();
  const result = page.getByTestId('jail-quiz-result');
  await expect(result).toContainText('Jawaban benar');
  await expect(result.getByRole('link', { name: /SUMBER SOAL/ })).toHaveAttribute('target', '_blank');
  expect(fixture.game.players[0].jailed).toBe(false);
  expect(fixture.game.decision.kind).toBe('roll');
  expect(fixture.game.turn).toBe(1);

  await result.getByRole('button', { name: 'Kembali ke papan', exact: true }).click();
  await expect(result).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('room-code')).toHaveText('POP234');
  await expect(page.getByTestId('jail-quiz-result')).toHaveCount(0);
});

test('a wrong answer reveals its source and waits for the player before starting attempt two', async ({ context, page }) => {
  const fixture = jailFixture();
  await mockSupabase(context, fixture.execute);
  await page.setViewportSize({ width: 390, height: 844 });
  await loginFeedback(page);
  await page.getByTestId('jail-quiz-ready').getByRole('button', { name: 'Mulai soal', exact: true }).click();

  await page.getByTestId('jail-quiz-active').locator(`[data-option-id="${answerFor(fixture.game, false)}"]`).click();
  const retry = page.getByTestId('jail-quiz-ready');
  await expect(retry).toContainText('Belum tepat');
  await expect(retry).toContainText(fixture.game.jailQuizResult!.correctAnswer);
  await expect(retry.getByRole('link')).toHaveAttribute('href', fixture.game.jailQuizResult!.source.url);
  expect(fixture.game.players[0].jailAttempts).toBe(1);
  expect(fixture.game.jailQuiz).toBeUndefined();

  await retry.getByRole('button', { name: 'Coba soal berikutnya', exact: true }).click();
  await expect(page.getByTestId('jail-quiz-active')).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Kesempatan 2 dari 3', exact: true })).toBeVisible();
  expect(fixture.game.jailQuizResult).toBeUndefined();
});

test('the server deadline survives reconnect and dispatches timeout only once', async ({ context, page }) => {
  const fixture = jailFixture();
  await mockSupabase(context, fixture.execute);
  await page.clock.install();
  await loginFeedback(page);
  await page.getByTestId('jail-quiz-ready').getByRole('button', { name: 'Mulai soal', exact: true }).click();
  await expect(page.getByTestId('jail-quiz-seconds')).toHaveText(/10/);

  fixture.advance(8_000);
  await page.clock.fastForward(8_000);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByTestId('jail-quiz-seconds')).toHaveText(/[12]/);

  fixture.advance(2_100);
  await page.clock.fastForward(2_100);
  await expect(page.getByTestId('jail-quiz-ready')).toContainText('Waktu habis');
  expect(fixture.actions.filter(action => action.type === 'jail_quiz_timeout')).toHaveLength(1);
  await page.clock.fastForward(5_000);
  expect(fixture.actions.filter(action => action.type === 'jail_quiz_timeout')).toHaveLength(1);
});

test('three failures show the bail result until dismissed even when the next player starts a quiz', async ({ context, page }) => {
  const fixture = jailFixture();
  await mockSupabase(context, fixture.execute);
  await page.setViewportSize({ width: 390, height: 844 });
  await loginFeedback(page);
  for (let attempt = 0; attempt < 3; attempt++) {
    const ready = page.getByTestId('jail-quiz-ready');
    await ready.getByRole('button', { name: attempt ? 'Coba soal berikutnya' : 'Mulai soal', exact: true }).click();
    await page.getByTestId('jail-quiz-active').locator(`[data-option-id="${answerFor(fixture.game, false)}"]`).click();
  }
  const result = page.getByTestId('jail-quiz-result');
  await expect(result).toContainText('Jaminan wajib Rp1.500.000');
  await expect(result).toContainText('Kamu dibebaskan, lalu giliran berakhir.');
  expect(fixture.game.players[0]).toMatchObject({ jailed: false, cash: 18_500_000 });
  expect(fixture.game.turnIndex).toBe(1);
  const finalAnswer = fixture.game.jailQuizResult!.correctAnswer;
  fixture.nextPlayerStartsQuestion();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(result).toContainText(finalAnswer);
  await page.reload();
  await expect(result).toContainText(finalAnswer);
  await expect(page.getByTestId('jail-quiz-active')).toHaveCount(0);
  await result.getByRole('button', { name: 'Kembali ke papan', exact: true }).click();
  await expect(result).toHaveCount(0);
});
