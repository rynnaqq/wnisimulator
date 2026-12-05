import { expect, type Page } from '@playwright/test';
import { applyGameAction, createGame, getGameView } from '../../packages/game/src/index';
import type { GameAction, GameState } from '../../packages/game/src/types';
import type { CloudCommand } from '../../packages/cloud/src/types';
import type { RoomView } from '../../packages/protocol/src/index';
import { displayUsernames, ids, usernames } from './harness';

export function feedbackFixture(randomValues = [0, .2, .8, .4, .7, .1]) {
  let game = createGame(ids.map((id, index) => ({ id, name: displayUsernames[index], character: index })), () => .5);
  let revision = 10;
  let randomIndex = 0;
  let lobby = false;
  const actions: GameAction[] = [];
  const rng = () => randomValues[randomIndex++ % randomValues.length];
  const room = (actor: string): RoomView => ({
    code: 'POP234', hostId: ids[0], myPlayerId: actor, status: lobby ? 'lobby' : game.status, revision,
    players: ids.map((id, index) => ({ id, name: displayUsernames[index], character: index, ready: true, connected: true })),
    game: lobby ? null : getGameView(game, actor),
  });
  return {
    get game() { return game; },
    actions,
    setup: (prepare: (state: GameState) => void) => prepare(game),
    execute: async (actor: string, command: CloudCommand) => {
      if (command.event === 'game:action') {
        const payload = command.payload as { version: number; action: GameAction };
        if (payload.version !== game.version) return { ok: false, error: 'Versi kedaluwarsa.', room: room(actor) };
        game = applyGameAction(game, actor, payload.action, rng); actions.push(payload.action); revision += 1;
      }
      if (command.event === 'room:rematch') { lobby = true; revision += 1; }
      return { ok: true, room: room(actor) };
    },
  };
}

export async function loginFeedback(page: Page, index = 0) {
  await page.goto('/');
  await page.getByLabel('Username', { exact: true }).fill(usernames[index]);
  await page.getByLabel('Password', { exact: true }).fill('warga-bersama-2026');
  await page.getByRole('button', { name: 'Masuk & mulai main', exact: true }).click();
  await expect(page.getByTestId('room-code')).toHaveText('POP234');
}

export async function movementRoll(page: Page) {
  const mobile = page.getByTestId('mobile-controls');
  if (await mobile.count()) await mobile.locator('[data-quick-action="roll"]').click();
  else await page.locator('[data-action="roll"]').click();
  await expect(page.getByTestId('dice-confirm')).toBeVisible();
  await page.getByTestId('dice-confirm').click();
}
