import { expect, test, type Page } from '@playwright/test';
import { expectPrompt, nav, setUpVisitor, waitForEditor } from '../helpers';

test.beforeEach(async ({ context }) => {
  await setUpVisitor(context);
});

const chooseFormat = async (page: Page, name: '1:1 square' | '9:16 tall') => {
  await page.getByRole('radio', { name }).click();
  await expect(page.getByRole('radio', { name })).toHaveAttribute('aria-checked', 'true');
  await waitForEditor(page);
};

// the controls that must always be on screen and usable
const offScreenControls = (page: Page) => page.evaluate(() => {
  const selector = '.navigationButton, .mosaicSelectorButton, .aspectRatioToggle, .scrubberSlider';
  return [...document.querySelectorAll(selector)]
    .filter((element) => {
      const box = element.getBoundingClientRect();
      return box.left < -1 || box.top < -1 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1;
    })
    .map((element) => element.className);
});

test('opens on the demo, ready to edit', async ({ page }) => {
  await page.goto('/');
  await waitForEditor(page);
  await expect(page.getByRole('radio', { name: '9:16 tall' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: '4 tiles' })).toHaveAttribute('aria-pressed', 'true');
});

test('every control has a name for screen readers', async ({ page }) => {
  await page.goto('/');
  await waitForEditor(page);
  for (const tiles of [2, 3, 4, 6, 9]) await expect(page.getByRole('button', { name: `${tiles} tiles` })).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Background frame' })).toHaveAttribute('aria-valuetext', /background \d+ of 20/);
  await expect(page.getByRole('radiogroup', { name: 'Video format' })).toBeVisible();
  // both sheets are closed, and inert, so their buttons can't be reached off screen
  await expect(page.locator('.popOver[inert]')).toHaveCount(2);
});

test('picking a tile count and a background frame updates the preview', async ({ page }) => {
  await page.goto('/');
  await waitForEditor(page);
  await page.getByRole('button', { name: '9 tiles' }).click();
  await expect(page.getByRole('img', { name: 'Preview of your 9-tile mosaic' })).toBeVisible();
  const slider = page.getByRole('slider', { name: 'Background frame' });
  const before = await slider.getAttribute('aria-valuenow');
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(slider).not.toHaveAttribute('aria-valuenow', before!);
});

test('the 9:16 controls hide and come back', async ({ page }) => {
  await page.goto('/');
  await waitForEditor(page);
  const controls = page.locator('.app_ui_container');
  await page.getByRole('button', { name: 'Hide controls' }).click();
  await expect(controls).toHaveClass(/app_ui_container--hidden/);
  await expect(controls).toHaveAttribute('inert', '');
  await page.getByRole('button', { name: 'Show controls' }).click();
  await expect(controls).not.toHaveClass(/app_ui_container--hidden/);
  // tapping the video does the same
  await page.locator('.video_area').click({ position: { x: 100, y: 100 } });
  await expect(controls).toHaveClass(/app_ui_container--hidden/);
});

test('switches between 9:16 and 1:1', async ({ page }) => {
  await page.goto('/');
  await waitForEditor(page);
  await chooseFormat(page, '1:1 square');
  const box = await page.locator('.video_area').boundingBox();
  expect(Math.round(box!.width)).toBe(Math.round(box!.height));
  await expect(page.getByRole('button', { name: 'Hide controls' })).toHaveCount(0);
  await chooseFormat(page, '9:16 tall');
});

test('the upload sheet opens and closes', async ({ page }) => {
  await page.goto('/');
  await waitForEditor(page);
  await nav(page, 'UPLOAD').click();
  const prompt = await expectPrompt(page, 'UPLOAD VIDEO');
  await expect(page.locator('.popOver:not([inert])')).toHaveCount(1);
  await prompt.getByRole('button', { name: 'CANCEL' }).click();
  await waitForEditor(page);
  await expect(page.locator('.popOver[inert]')).toHaveCount(2);
});

// screens the layout has to fit, from a small phone with its toolbars showing
// to a phone held sideways
const SCREENS = [
  { name: 'iPhone 13', width: 390, height: 844 },
  { name: 'iPhone SE with toolbars', width: 375, height: 553 },
  { name: 'small phone', width: 320, height: 568 },
  { name: 'landscape', width: 844, height: 390 }
];

for (const screen of SCREENS) {
  test(`every control is on screen: ${screen.name} (${screen.width}x${screen.height})`, async ({ page }) => {
    await page.setViewportSize({ width: screen.width, height: screen.height });
    await page.goto('/');
    await waitForEditor(page);
    expect(await offScreenControls(page), '9:16').toEqual([]);
    await chooseFormat(page, '1:1 square');
    expect(await offScreenControls(page), '1:1').toEqual([]);
    const scroll = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
    expect(scroll).toEqual([screen.width, screen.height]);
  });
}

test('the layout follows a rotation', async ({ page }) => {
  await page.goto('/');
  await waitForEditor(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('.app_stage')).toHaveClass(/app_stage--landscape/);
  expect(await offScreenControls(page)).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.app_stage')).not.toHaveClass(/app_stage--landscape/);
  // the page must not stay at the landscape width
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  expect(await offScreenControls(page)).toEqual([]);
});

// counts the preview's canvas draws and keeps every video the page makes, so a
// test can see whether the preview is still drawing and decoding
const watchPreview = (page: Page) => page.addInitScript(() => {
  const watched = window as unknown as { draws: number; videos: HTMLVideoElement[] };
  watched.draws = 0;
  watched.videos = [];
  const drawImage = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
    watched.draws++;
    return (drawImage as (...a: unknown[]) => void).apply(this, args);
  };
  const createElement = document.createElement.bind(document);
  document.createElement = ((tag: string, options?: ElementCreationOptions) => {
    const element = createElement(tag, options);
    if (tag === 'video') watched.videos.push(element as HTMLVideoElement);
    return element;
  }) as typeof document.createElement;
});

// draws over one second, and how many loaded videos are playing at the end
const previewActivity = (page: Page) => page.evaluate(async () => {
  const watched = window as unknown as { draws: number; videos: HTMLVideoElement[] };
  const before = watched.draws;
  await new Promise((done) => setTimeout(done, 1000));
  return {
    draws: watched.draws - before,
    playing: watched.videos.filter((video) => video.getAttribute('src') && !video.paused).length
  };
});

const expectPreviewRunning = async (page: Page) => {
  // a tile is drawn for 2 of every few seconds, so allow for a quiet moment
  await expect.poll(async () => {
    const { draws, playing } = await previewActivity(page);
    return draws > 0 && playing > 0;
  }, { timeout: 20_000 }).toBe(true);
};

const setTabHidden = (page: Page, hidden: boolean) => page.evaluate((hidden) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);

test('the preview stops behind the upload sheet and in a hidden tab, then carries on', async ({ page }) => {
  await watchPreview(page);
  await page.goto('/');
  await waitForEditor(page);
  await expectPreviewRunning(page);

  await nav(page, 'UPLOAD').click();
  const sheet = await expectPrompt(page, 'UPLOAD VIDEO');
  expect(await previewActivity(page)).toEqual({ draws: 0, playing: 0 });
  await sheet.getByRole('button', { name: 'CANCEL' }).click();
  await waitForEditor(page);
  await expectPreviewRunning(page);

  await setTabHidden(page, true);
  expect(await previewActivity(page)).toEqual({ draws: 0, playing: 0 });
  await setTabHidden(page, false);
  await expectPreviewRunning(page);
});
