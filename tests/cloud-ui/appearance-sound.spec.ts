import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { feedbackFixture, loginFeedback, movementRoll } from './feedback-fixture';
import { ids, mockSupabase, resetMockAccounts } from './harness';

type Theme = 'light' | 'dark';
type AudioProbe = {
  contexts: number;
  oscillators: number;
  starts: number;
  stops: number;
  gains: number;
  resumes: number;
};

async function expectTheme(page: Page, theme: Theme) {
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', theme === 'dark' ? '#111e19' : '#f7f7f2');
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(theme);
}

async function openSettings(page: Page) {
  await page.getByRole('button', { name: 'Pengaturan', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Pengaturan', exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function expectNoHorizontalOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
  expect.soft(dimensions.document, `document width ${dimensions.document}px should fit viewport ${dimensions.viewport}px`).toBeLessThanOrEqual(dimensions.viewport);
}

async function expectTapTarget(locator: Locator) {
  const box = await locator.boundingBox();
  expect.soft(box, 'tap target should have a rendered box').not.toBeNull();
  if (!box) return;
  expect.soft(box.width).toBeGreaterThanOrEqual(44);
  expect.soft(box.height).toBeGreaterThanOrEqual(44);
}

type ContrastFailure = {
  surface?: string;
  text?: string;
  className: string | null;
  ratio: number;
  foreground: string;
  background: number[];
};

async function renderedContrastFailures(elements: Locator, minimum = 4.5): Promise<ContrastFailure[]> {
  return elements.evaluateAll((nodes, threshold) => {
    type Color = number[];
    const rgba = (text: string): Color => {
      const numbers = text.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0];
      if (text.startsWith('color(srgb ')) return [numbers[0] * 255, numbers[1] * 255, numbers[2] * 255, numbers[3] ?? 1];
      return [numbers[0], numbers[1], numbers[2], numbers[3] ?? 1];
    };
    const blend = (front: Color, back: Color): Color => [0, 1, 2]
      .map(index => front[index] * front[3] + back[index] * (1 - front[3])).concat(1);
    const luminance = (color: Color) => color.slice(0, 3).map(channel => {
      const value = channel / 255;
      return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
    }).reduce((sum, channel, index) => sum + channel * [.2126, .7152, .0722][index], 0);
    return nodes.flatMap(node => {
      if (!node.getClientRects().length || node.closest(':disabled')) return [];
      const style = getComputedStyle(node);
      const ancestors: Element[] = [];
      for (let ancestor: Element | null = node; ancestor; ancestor = ancestor.parentElement) ancestors.unshift(ancestor);
      const background = ancestors.reduce((color, ancestor) => blend(rgba(getComputedStyle(ancestor).backgroundColor), color), [255, 255, 255, 1]);
      const foreground = blend(rgba(style.color), background);
      const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
      const ratio = (light + .05) / (dark + .05);
      return ratio + .01 < threshold ? [{
        text: node.textContent?.trim().slice(0, 65),
        className: node.getAttribute('class'),
        ratio: Number(ratio.toFixed(2)),
        foreground: style.color,
        background,
      }] : [];
    });
  }, minimum);
}

async function installNativeAudioProbe(context: BrowserContext) {
  await context.addInitScript(() => {
    const scope = window as typeof window & { __audioProbe?: AudioProbe };
    const NativeAudioContext = scope.AudioContext;
    const probe: AudioProbe = { contexts: 0, oscillators: 0, starts: 0, stops: 0, gains: 0, resumes: 0 };
    scope.__audioProbe = probe;
    if (!NativeAudioContext) return;
    scope.AudioContext = new Proxy(NativeAudioContext, {
      construct(Target, argumentsList, NewTarget) {
        const audio = Reflect.construct(Target, argumentsList, NewTarget) as AudioContext;
        probe.contexts += 1;
        const createOscillator = audio.createOscillator.bind(audio);
        const createGain = audio.createGain.bind(audio);
        const resume = audio.resume.bind(audio);
        audio.createOscillator = () => {
          probe.oscillators += 1;
          const oscillator = createOscillator();
          const start = oscillator.start.bind(oscillator);
          const stop = oscillator.stop.bind(oscillator);
          oscillator.start = when => { probe.starts += 1; start(when); };
          oscillator.stop = when => { probe.stops += 1; stop(when); };
          return oscillator;
        };
        audio.createGain = () => { probe.gains += 1; return createGain(); };
        audio.resume = async () => { probe.resumes += 1; await resume(); };
        return audio;
      },
    });
  });
}

async function audioProbe(page: Page): Promise<AudioProbe> {
  return page.evaluate(() => (window as typeof window & { __audioProbe: AudioProbe }).__audioProbe);
}

async function publishCardEvent(fixture: ReturnType<typeof feedbackFixture>, page: Page, id: number) {
  fixture.setup(state => {
    state.events = [...(state.events ?? []), { id, turn: state.turn, playerId: ids[1], kind: 'card_drawn', cardId: 'main-dukun' }];
    state.version += 1;
  });
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
}

test.beforeEach(() => resetMockAccounts());

test('saved appearance is applied before React, persists on auth reload, and has no audio or preference side effects', async ({ context, page }) => {
  await context.addInitScript(() => {
    if (localStorage.getItem('wni-theme') === null) localStorage.setItem('wni-theme', 'dark');
    const scope = window as typeof window & { __themeAtInteractive?: string };
    document.addEventListener('readystatechange', () => {
      if (document.readyState === 'interactive') scope.__themeAtInteractive = document.documentElement.dataset.theme;
    });
  });
  await installNativeAudioProbe(context);
  await mockSupabase(context);
  await page.goto('/');

  await expectTheme(page, 'dark');
  await expect(page.getByTestId('theme-toggle')).toHaveAccessibleName('Aktifkan mode terang');
  expect(await page.evaluate(() => (window as typeof window & { __themeAtInteractive?: string }).__themeAtInteractive)).toBe('dark');
  expect(await audioProbe(page)).toMatchObject({ contexts: 0, oscillators: 0 });

  await page.getByTestId('theme-toggle').click();
  await expectTheme(page, 'light');
  expect(await page.evaluate(() => ({
    theme: localStorage.getItem('wni-theme'),
    muted: localStorage.getItem('wni-muted'),
    volume: localStorage.getItem('wni-audio-volume'),
  }))).toEqual({ theme: 'light', muted: null, volume: null });
  expect(await audioProbe(page)).toMatchObject({ contexts: 0, oscillators: 0 });

  await page.reload();
  await expectTheme(page, 'light');
  expect(await page.evaluate(() => (window as typeof window & { __themeAtInteractive?: string }).__themeAtInteractive)).toBe('light');
  expect(await audioProbe(page)).toMatchObject({ contexts: 0, oscillators: 0 });
});

test('light is the default and explicit system appearance follows OS changes across tabs', async ({ context, page }) => {
  const fixture = feedbackFixture();
  await mockSupabase(context, fixture.execute);
  await context.addInitScript(() => {
    const scope = window as typeof window & { __themeAtInteractive?: string };
    document.addEventListener('readystatechange', () => {
      if (document.readyState === 'interactive') scope.__themeAtInteractive = document.documentElement.dataset.theme;
    });
  });
  await page.emulateMedia({ colorScheme: 'dark' });
  await loginFeedback(page);
  await expectTheme(page, 'light');
  expect(await page.evaluate(() => (window as typeof window & { __themeAtInteractive?: string }).__themeAtInteractive)).toBe('light');

  const other = await context.newPage();
  await other.emulateMedia({ colorScheme: 'dark' });
  await other.goto('/');
  await expect(other.getByTestId('room-code')).toHaveText('POP234');
  await expectTheme(other, 'light');

  const settings = await openSettings(page);
  await settings.getByRole('radio', { name: 'Sistem', exact: true }).click();
  await expectTheme(page, 'dark');
  await expectTheme(other, 'dark');

  await page.emulateMedia({ colorScheme: 'light' });
  await expectTheme(page, 'light');
  await expectTheme(other, 'dark');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectTheme(page, 'dark');
  await settings.getByRole('radio', { name: 'Terang', exact: true }).click();
  await expectTheme(page, 'light');
  await expectTheme(other, 'light');

  await page.emulateMedia({ colorScheme: 'light' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectTheme(page, 'light');

  await settings.getByRole('button', { name: 'Simpan kenyamanan', exact: true }).click();
  const otherSettings = await openSettings(other);
  await otherSettings.getByRole('radio', { name: 'Sistem', exact: true }).click();
  await expectTheme(other, 'dark');
  await expectTheme(page, 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expectTheme(page, 'light');
  await expectTheme(other, 'dark');
  expect(await page.evaluate(() => localStorage.getItem('wni-theme'))).toBe('system');
  await other.reload();
  await expectTheme(other, 'dark');
});

test('settings radios rove by keyboard and explicit sound preferences survive reload', async ({ context, page }) => {
  const fixture = feedbackFixture();
  await mockSupabase(context, fixture.execute);
  await loginFeedback(page);
  const dialog = await openSettings(page);
  const light = dialog.getByRole('radio', { name: 'Terang', exact: true });
  const dark = dialog.getByRole('radio', { name: 'Gelap', exact: true });
  const system = dialog.getByRole('radio', { name: 'Sistem', exact: true });

  await system.focus();
  await page.keyboard.press('Home');
  await expect(light).toBeFocused();
  await expect(light).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(dark).toBeFocused();
  await expect(dark).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('End');
  await expect(system).toBeFocused();
  await expect(system).toHaveAttribute('aria-checked', 'true');
  await dark.click();

  const sound = dialog.getByRole('checkbox', { name: /Suara permainan/ });
  const volume = dialog.getByRole('slider', { name: 'Volume suara', exact: true });
  await expect(sound).toBeChecked();
  await sound.click();
  expect(await page.evaluate(() => localStorage.getItem('wni-muted'))).toBe('true');
  await sound.click();
  expect(await page.evaluate(() => localStorage.getItem('wni-muted'))).toBe('false');
  await volume.fill('35');
  await expect(dialog.locator('output')).toHaveText('35%');
  await dialog.getByRole('button', { name: 'Simpan kenyamanan', exact: true }).click();

  expect(await page.evaluate(() => ({
    theme: localStorage.getItem('wni-theme'),
    muted: localStorage.getItem('wni-muted'),
    volume: localStorage.getItem('wni-audio-volume'),
  }))).toEqual({ theme: 'dark', muted: 'false', volume: '0.35' });
  await page.reload();
  await expect(page.getByTestId('room-code')).toHaveText('POP234');
  await expectTheme(page, 'dark');
  await expect(page.getByRole('button', { name: 'Matikan suara', exact: true })).toBeVisible();
  const reloaded = await openSettings(page);
  await expect(reloaded.getByRole('radio', { name: 'Gelap', exact: true })).toHaveAttribute('aria-checked', 'true');
  await expect(reloaded.getByRole('checkbox', { name: /Suara permainan/ })).toBeChecked();
  await expect(reloaded.getByRole('slider', { name: 'Volume suara', exact: true })).toHaveValue('35');
  await expect(reloaded.locator('output')).toHaveText('35%');
  await reloaded.getByRole('button', { name: 'Simpan kenyamanan', exact: true }).click();

  await page.getByRole('button', { name: 'Matikan suara', exact: true }).click();
  expect(await page.evaluate(() => localStorage.getItem('wni-muted'))).toBe('true');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Aktifkan suara', exact: true })).toBeVisible();
});

test('preview uses one native audio context and mute or zero volume suppresses later cues', async ({ context, page }) => {
  const fixture = feedbackFixture();
  await installNativeAudioProbe(context);
  await mockSupabase(context, fixture.execute);
  await loginFeedback(page);
  expect(await audioProbe(page)).toMatchObject({ contexts: 0, oscillators: 0 });

  let dialog = await openSettings(page);
  expect(await audioProbe(page)).toMatchObject({ contexts: 1, oscillators: 0 });
  await dialog.getByRole('button', { name: 'Coba suara', exact: true }).click();
  await expect.poll(async () => (await audioProbe(page)).oscillators).toBeGreaterThan(0);
  const afterPreview = await audioProbe(page);
  expect(afterPreview).toMatchObject({ contexts: 1 });
  expect(afterPreview.starts).toBeGreaterThan(0);
  expect(afterPreview.stops).toBeGreaterThan(0);
  expect(afterPreview.gains).toBeGreaterThan(0);

  await dialog.getByRole('checkbox', { name: /Suara permainan/ }).click();
  await dialog.getByRole('button', { name: 'Simpan kenyamanan', exact: true }).click();
  await publishCardEvent(fixture, page, 901);
  await page.waitForTimeout(300);
  expect((await audioProbe(page)).oscillators).toBe(afterPreview.oscillators);

  dialog = await openSettings(page);
  await dialog.getByRole('checkbox', { name: /Suara permainan/ }).click();
  await dialog.getByRole('slider', { name: 'Volume suara', exact: true }).fill('0');
  await expect(dialog.getByRole('button', { name: 'Coba suara', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Simpan kenyamanan', exact: true }).click();
  await publishCardEvent(fixture, page, 902);
  await page.waitForTimeout(300);
  expect((await audioProbe(page)).oscillators).toBe(afterPreview.oscillators);

  dialog = await openSettings(page);
  await dialog.getByRole('slider', { name: 'Volume suara', exact: true }).fill('55');
  await dialog.getByRole('button', { name: 'Simpan kenyamanan', exact: true }).click();
  await publishCardEvent(fixture, page, 903);
  await expect.poll(async () => (await audioProbe(page)).oscillators).toBeGreaterThan(afterPreview.oscillators);
  expect((await audioProbe(page)).contexts).toBe(1);
});

test('game audio is silent on initial snapshots and replay, then sounds only after an actual roll delta', async ({ context, page }) => {
  const fixture = feedbackFixture();
  await installNativeAudioProbe(context);
  await mockSupabase(context, fixture.execute);
  await loginFeedback(page);
  expect(await audioProbe(page)).toMatchObject({ contexts: 0, oscillators: 0 });

  await page.reload();
  await expect(page.getByTestId('room-code')).toHaveText('POP234');
  expect(await audioProbe(page)).toMatchObject({ contexts: 0, oscillators: 0 });

  await movementRoll(page);
  await expect.poll(async () => (await audioProbe(page)).oscillators).toBeGreaterThan(0);
  const afterRoll = await audioProbe(page);
  expect(afterRoll.contexts).toBe(1);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForTimeout(400);
  expect((await audioProbe(page)).oscillators).toBe(afterRoll.oscillators);
});

test('an initially muted game records no oscillator calls for a real roll', async ({ context, page }) => {
  const fixture = feedbackFixture();
  await context.addInitScript(() => {
    localStorage.setItem('wni-muted', 'true');
    localStorage.setItem('wni-audio-volume', '0.55');
  });
  await installNativeAudioProbe(context);
  await mockSupabase(context, fixture.execute);
  await loginFeedback(page);
  await expect(page.getByRole('button', { name: 'Aktifkan suara', exact: true })).toBeVisible();
  await movementRoll(page);
  await page.waitForTimeout(300);
  expect(await audioProbe(page)).toMatchObject({ contexts: 1, oscillators: 0, starts: 0 });
});

test('bounded light and dark visual pass covers auth and game at phone and desktop sizes', async ({ browser }) => {
  test.setTimeout(90_000);
  const contrastFailures: ContrastFailure[] = [];
  const gameContrastSelector = [
    '.main-nav button',
    '.board-caption',
    '.board-caption small',
    '.board-view-controls button span',
    '.board-size-control output',
    '.board-live-heading',
    '.center-top',
    '.board-current-turn small',
    '.board-current-turn strong',
    '.center-dice > div:last-child > span',
    '.center-dice p',
    '.board-current-location small',
    '.board-current-location strong',
    '.board-current-location > span > span',
    '.board-center-footer',
  ].join(', ');
  const collectContrast = async (surface: string, elements: Locator, minimum = 4.5) => {
    contrastFailures.push(...(await renderedContrastFailures(elements, minimum)).map(failure => ({ surface, ...failure })));
  };
  for (const viewport of [{ width: 360, height: 740 }, { width: 1366, height: 900 }]) {
    const context = await browser.newContext({ baseURL: 'http://localhost:5174', viewport, colorScheme: 'light' });
    const fixture = feedbackFixture();
    await mockSupabase(context, fixture.execute);
    const page = await context.newPage();
    await page.goto('/');
    await expectTheme(page, 'light');
    await expectTapTarget(page.getByTestId('theme-toggle'));
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: `.tmp/clean-ui-auth-light-${viewport.width}.png` });

    await page.getByTestId('theme-toggle').click();
    await expectTheme(page, 'dark');
    await expectNoHorizontalOverflow(page);
    await collectContrast(`auth-dark-${viewport.width}`, page.locator('.auth-story h1, .auth-story-copy, .auth-form-card h2, .auth-form-card label, .auth-form-card small, .auth-tabs button, .auth-submit'));
    await page.screenshot({ path: `.tmp/clean-ui-auth-dark-${viewport.width}.png` });

    await loginFeedback(page);
    await expectTheme(page, 'dark');
    await expectTapTarget(page.getByTestId('theme-toggle'));
    await expectTapTarget(page.locator('.sound-toggle'));
    await expectNoHorizontalOverflow(page);
    await collectContrast(`game-dark-${viewport.width}`, page.locator(gameContrastSelector));
    await page.screenshot({ path: `.tmp/clean-ui-game-dark-${viewport.width}.png` });

    await page.getByTestId('theme-toggle').click();
    await expectTheme(page, 'light');
    await expectNoHorizontalOverflow(page);
    await collectContrast(`game-light-${viewport.width}`, page.locator(gameContrastSelector));
    await page.screenshot({ path: `.tmp/clean-ui-game-light-${viewport.width}.png` });

    await page.getByTestId('theme-toggle').click();
    const settings = await openSettings(page);
    await expectNoHorizontalOverflow(page);
    await expectTapTarget(settings.getByRole('radio', { name: 'Terang', exact: true }));
    await expectTapTarget(settings.getByRole('radio', { name: 'Gelap', exact: true }));
    await expectTapTarget(settings.getByRole('radio', { name: 'Sistem', exact: true }));
    await collectContrast(`settings-dark-${viewport.width}`, settings.locator('h2, h3, strong, small, label, .theme-option span, .sound-preview, .full-width, output'));
    await page.screenshot({ path: `.tmp/clean-ui-settings-dark-${viewport.width}.png` });
    await settings.getByRole('button', { name: 'Simpan kenyamanan', exact: true }).click();

    if (viewport.width === 1366) {
      await page.getByRole('button', { name: 'Kartu kehidupan', exact: true }).click();
      await expect(page.locator('.library-card').first()).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await collectContrast('library-dark-1366', page.locator('.library-card h2, .library-card p, .library-count, .filter-tabs button'));
      await page.screenshot({ path: '.tmp/clean-ui-library-dark-1366.png' });

      await page.locator('.library-card').first().click();
      const card = page.getByRole('dialog');
      await expect(card).toBeVisible();
      await collectContrast('card-dialog-dark-1366', card.locator('h2, p, strong, small, .button, a'));
      await page.screenshot({ path: '.tmp/clean-ui-card-dialog-dark-1366.png' });
      await card.getByRole('button', { name: 'Tutup', exact: true }).click();

      await page.getByRole('button', { name: 'Teman', exact: true }).click();
      const social = page.getByTestId('social-panel');
      await expect(social).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await collectContrast('social-dark-1366', social.locator('h1, h2, p, label, button span, small, strong'));
      await page.screenshot({ path: '.tmp/clean-ui-social-dark-1366.png' });
    }
    await context.close();
  }
  expect(contrastFailures).toEqual([]);
});
