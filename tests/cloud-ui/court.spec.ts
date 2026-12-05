import { test, expect } from '@playwright/test';
import { ids, mockSupabase } from './harness';
import { feedbackFixture, loginFeedback } from './feedback-fixture';

const cases = [
  { name: '1–2', rng: 0, die: '1', verdict: 'MASUK LAPAS', consequence: 'Separuh uang tunai disita: Rp10.000.000.', cash: 10_000_000, jailed: true },
  { name: '3–4', rng: .34, die: '3', verdict: 'MASUK LAPAS', consequence: 'Bayar denda Rp1.500.000.', cash: 18_500_000, jailed: true },
  { name: '5–6', rng: .9, die: '6', verdict: 'BEBAS', consequence: 'Terima Rp1.000.000.', cash: 21_000_000, jailed: false },
] as const;

for (const scenario of cases) {
  test(`court range ${scenario.name} explains the risk and shows its verdict before the next action`, async ({ context, page }) => {
    const fixture = feedbackFixture([scenario.rng]);
    fixture.setup(state => {
      state.players[0].position = 30;
      state.players[1].skipTurns = 1;
      state.players[2].skipTurns = 1;
      state.decision = {
        playerId: ids[0], kind: 'court', title: 'Pengadilan',
        description: 'Dadu Pengadilan menentukan putusan, bukan langkah pion.',
        options: [{ id: 'court-roll', label: 'Lempar dadu Pengadilan', action: { type: 'court_roll' }, tone: 'primary' }],
      };
    });
    await mockSupabase(context, fixture.execute);
    await page.setViewportSize(scenario.die === '1' ? { width: 360, height: 740 } : { width: 390, height: 844 });
    await loginFeedback(page);

    const hearing = page.getByTestId('court-hearing');
    await expect(hearing).toBeVisible();
    await expect(hearing).toContainText('vonis Pengadilan, bukan jumlah langkah pion');
    await expect(hearing).toContainText('1–2Masuk LapasSeparuh uang tunai disita');
    await expect(hearing).toContainText('3–4Masuk LapasBayar denda Rp1.500.000');
    await expect(hearing).toContainText('5–6BebasTerima Rp1.000.000');
    await expect(hearing.getByRole('button', { name: 'Lempar dadu Pengadilan', exact: true })).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: `.tmp/court-hearing-${scenario.die}.png` });

    if (scenario.die === '1') {
      await page.getByRole('button', { name: 'Tutup', exact: true }).click();
      await expect(hearing).toHaveCount(0);
      await page.getByTestId('mobile-controls').locator('[data-quick-action="court_roll"]').click();
      await expect(hearing).toBeVisible();
      expect(fixture.actions).toHaveLength(0);
    }

    await hearing.getByRole('button', { name: 'Lempar dadu Pengadilan', exact: true }).click();
    const result = page.getByTestId('card-dice-result');
    await expect(result).toBeVisible();
    await expect(result).toHaveAttribute('data-dice-context', 'court');
    await expect(page.locator('dialog[open]')).toHaveCount(1);
    await expect(result.getByTestId('event-dice-value')).toHaveText(scenario.die);
    await expect(result.getByTestId('court-verdict')).toHaveText(scenario.verdict);
    await expect(result).toContainText(scenario.consequence);
    await expect(result).toContainText(scenario.jailed ? 'PengadilanLapas' : 'PengadilanBebas');
    await expect(page.getByTestId('jail-quiz-ready')).toHaveCount(0);
    await expect(result.getByRole('button', { name: 'Mengerti', exact: true })).toBeInViewport({ ratio: 1 });
    expect(fixture.game.players[0]).toMatchObject({ cash: scenario.cash, jailed: scenario.jailed });
    await page.screenshot({ path: `.tmp/court-verdict-${scenario.die}.png` });

    await result.getByRole('button', { name: 'Mengerti', exact: true }).click();
    await expect(result).toHaveCount(0);
    if (scenario.jailed) {
      const quiz = page.getByTestId('jail-quiz-ready');
      await expect(quiz).toBeVisible();
      await expect(page.locator('dialog[open]')).toHaveCount(1);
      await expect(quiz).toContainText('Gagal tiga kali: tebusan Rp1,5 juta, lalu giliran selesai.');
      expect(fixture.game.decision.kind).toBe('jail');
    } else {
      await expect(page.getByTestId('jail-quiz-ready')).toHaveCount(0);
      expect(fixture.game.decision.kind).toBe('roll');
    }
  });
}

test('an unpaid court fine keeps the verdict die distinct from movement on the board', async ({ context, page }) => {
  const fixture = feedbackFixture([.34]);
  fixture.setup(state => {
    state.players[0].cash = 100_000;
    state.players[0].position = 30;
    state.properties.aceh.ownerId = ids[0];
    state.decision = { playerId: ids[0], kind: 'court', title: 'Pengadilan', description: '', options: [{ id: 'court-roll', label: '', action: { type: 'court_roll' } }] };
  });
  await mockSupabase(context, fixture.execute);
  await page.setViewportSize({ width: 1366, height: 768 });
  await loginFeedback(page);
  await page.getByTestId('court-hearing').getByRole('button', { name: 'Lempar dadu Pengadilan', exact: true }).click();
  const result = page.getByTestId('card-dice-result');
  await expect(result.getByTestId('court-verdict')).toHaveText('MASUK LAPAS');
  await result.getByRole('button', { name: 'Mengerti', exact: true }).click();
  expect(fixture.game.decision.kind).toBe('liquidate');
  expect(fixture.game.players[0]).toMatchObject({ position: 10, jailed: true });
  await expect(page.locator('.center-dice')).toContainText('PUTUSAN PENGADILAN');
  await expect(page.locator('.center-dice')).not.toContainText('3 LANGKAH');
  await expect(page.locator('.board-route-note')).toHaveCount(0);
});
