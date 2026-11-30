import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';
import { CLIPS, colourAt, expectPrompt, probe, setUpVisitor, uploadClip, videoDir, waitForEditor } from '../helpers';

test.beforeEach(async ({ context }) => {
  await setUpVisitor(context);
});

// the test clip is red for its first 20 seconds and blue for the last 20
test('a long video opens the trim screen, and only the chosen 15 seconds are kept', async ({ page }) => {
  await page.goto('/');
  await waitForEditor(page);

  const assetID = await uploadClip(page, 'long40.mp4', async () => {
    const trim = await expectPrompt(page, 'TRIM VIDEO');
    await expect(trim).toContainText('Choose 15 seconds from your 40-second video.');
    // move the window to the end: 25 to 40 seconds
    const slider = page.getByRole('slider', { name: 'Start of the selected 15 seconds' });
    await slider.focus();
    await page.keyboard.press('End');
    await expect(trim.locator('.trimVideo__times')).toHaveText(/0:25.*0:40/);
    await trim.getByRole('button', { name: 'USE CLIP' }).click();
  });

  const cropped = `${videoDir(assetID)}/cropped.mov`;
  expect(Number(probe(cropped, 'format=duration'))).toBeCloseTo(15, 0);
  expect(colourAt(cropped, 0.5)).toBe('blue');
  expect(colourAt(cropped, 14.5)).toBe('blue');
});

test('cancelling the trim screen uploads nothing', async ({ page }) => {
  await page.goto('/');
  await waitForEditor(page);
  let uploads = 0;
  page.on('request', (request) => { if (request.url().endsWith('/uploadvideo')) uploads++; });
  await page.getByRole('navigation', { name: 'Steps' }).getByRole('button', { name: 'UPLOAD' }).click();
  await page.locator('.uploadVideo__input').setInputFiles(resolve(CLIPS, 'long40.mp4'));
  const trim = await expectPrompt(page, 'TRIM VIDEO');
  await trim.getByRole('button', { name: 'CANCEL' }).click();
  await waitForEditor(page);
  expect(uploads).toBe(0);
});
