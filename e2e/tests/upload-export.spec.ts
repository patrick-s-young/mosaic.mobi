import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { CLIPS, expectPrompt, inBackend, nav, probe, setUpVisitor, uploadClip, videoDir, waitForEditor } from '../helpers';

test.beforeEach(async ({ context }) => {
  await setUpVisitor(context);
});

test('upload a video with sound, export it, and get a standard 9:16 MP4 with the sound', async ({ page }) => {
  await page.goto('/');
  await waitForEditor(page);
  const assetID = await uploadClip(page, 'sound6.mp4');

  // the next step is pointed out
  await expect(page.getByText('Your video is ready!')).toBeVisible();

  // the processed files the editor uses
  const dir = videoDir(assetID);
  expect(probe(`${dir}/cropped_9x16.mov`, 'stream=width,height')).toBe('1080,1920');
  expect(probe(`${dir}/resized_9x16.mov`, 'stream=width,height')).toBe('320,576');
  expect(Number(inBackend(`ls ${dir} | grep -cE '^img[0-9]{3}_9x16\\.jpg$'`))).toBeGreaterThanOrEqual(20);
  // the editor's background frames are half size, as phones download them
  expect(probe(`${dir}/img011_9x16.jpg`, 'stream=width,height')).toBe('540,960');
  expect(probe(`${dir}/img011.jpg`, 'stream=width,height')).toBe('540,540');
  // and the same frames at full size and high quality, which only the export uses
  expect(Number(inBackend(`ls ${dir} | grep -cE '^bg[0-9]{3}(_9x16)?\\.jpg$'`))).toBeGreaterThanOrEqual(40);
  expect(probe(`${dir}/bg011_9x16.jpg`, 'stream=width,height')).toBe('1080,1920');
  const size = (file: string) => Number(inBackend(`stat -c %s ${dir}/${file}`));
  expect(size('bg011_9x16.jpg')).toBeGreaterThan(size('img011_9x16.jpg'));

  // keep the original sound, then export
  const sound = page.getByRole('button', { name: 'Keep original sound' });
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '6 tiles' }).click();
  await nav(page, 'EXPORT').click();
  const ready = await expectPrompt(page, 'VIDEO READY', 90_000);
  await expect(ready.locator('video')).toBeInViewport();

  const output = `${dir}/${inBackend(`ls -t ${dir} | grep -E '^mosaic_.*_sound\\.mp4$' | head -1`)}`;
  const video = probe(output, 'stream=codec_type,codec_name,width,height,pix_fmt,color_range').split('\n');
  // standard range, which every player shows the same way
  expect(video).toContain('h264,video,1080,1920,yuv420p,tv');
  expect(video).toContain('aac,audio');
  expect(Number(probe(output, 'format=duration'))).toBeCloseTo(15, 0);

  // BACK returns to the editor
  await ready.getByRole('button', { name: 'BACK' }).click();
  await waitForEditor(page);
});

test('a 1:1 export is a standard square MP4', async ({ page }) => {
  await page.goto('/');
  await waitForEditor(page);
  const assetID = await uploadClip(page, 'sound6.mp4');
  await page.getByRole('radio', { name: '1:1 square' }).click();
  await waitForEditor(page);
  await page.getByRole('button', { name: '2 tiles' }).click();
  await nav(page, 'EXPORT').click();
  await expectPrompt(page, 'VIDEO READY', 90_000);
  const dir = videoDir(assetID);
  const output = `${dir}/${inBackend(`ls -t ${dir} | grep -E '^mosaic_.*1x1_2_.*\\.mp4$' | head -1`)}`;
  expect(probe(output, 'stream=codec_name,width,height,pix_fmt,color_range')).toBe('h264,1080,1080,yuv420p,tv');
});

test('a video shorter than two seconds is turned away with a clear message', async ({ page }) => {
  await page.goto('/');
  await waitForEditor(page);
  await nav(page, 'UPLOAD').click();
  await page.locator('.uploadVideo__input').setInputFiles(resolve(CLIPS, 'short1.mp4'));
  const failed = await expectPrompt(page, 'UPLOAD FAILED');
  await expect(failed).toContainText('too short');
  await failed.getByRole('button', { name: 'CANCEL' }).click();
  await waitForEditor(page);
});

test('cancelling an export stops it and returns to the editor', async ({ page }) => {
  await page.goto('/');
  await waitForEditor(page);
  await uploadClip(page, 'sound6.mp4');
  await page.getByRole('button', { name: '3 tiles' }).click();
  await nav(page, 'EXPORT').click();
  const exporting = await expectPrompt(page, 'EXPORTING');
  await expect.poll(() => inBackend('pidof ffmpeg | wc -w'), { timeout: 10_000 }).not.toBe('0');
  await exporting.getByRole('button', { name: 'CANCEL' }).click();
  await waitForEditor(page);
  // ffmpeg is stopped, not left running for nobody
  await expect.poll(() => inBackend('pidof ffmpeg | wc -w'), { timeout: 10_000 }).toBe('0');
});
