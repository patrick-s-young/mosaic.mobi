import { expect, test } from '@playwright/test';

// The admin page lists archived uploads from S3, which the test stack doesn't
// have, so the page is the real one and its two API answers are made up here.
// Signed links point at files the stack does serve (the demo's) or at ones it
// doesn't, to stand in for files missing from S3.
test.use({ httpCredentials: { username: 'admin', password: process.env.ADMIN_PASSWORD || 'local-admin' } });

const EXISTING = { 'img001.jpg': '/uploads/330055/img011.jpg', 'render.jpg': '/uploads/330055/img011_9x16.jpg', 'render.mp4': '/uploads/330055/resized_9x16.mov' };
const MISSING = '/uploads/missing-asset/img001.jpg';

const assets = [
  { assetID: 'never-exported', uploadedAt: '2026-12-03T10:00:00Z', location: { country: 'Italy' }, renders: [] },
  {
    assetID: 'exported', uploadedAt: '2026-12-03T09:00:00Z', location: { country: 'Iraq' },
    renders: [{ numTiles: 4, aspectRatio: '9x16', scrubberFrame: 'img011.jpg', outputFilename: 'render.mp4', renderedAt: '2026-12-03T09:05:00Z' }]
  },
  {
    assetID: 'files-gone', uploadedAt: '2026-12-03T08:00:00Z', location: null,
    renders: [{ numTiles: 2, aspectRatio: '1x1', scrubberFrame: 'img005.jpg', outputFilename: 'render.mp4', renderedAt: '2026-12-03T08:05:00Z' }]
  }
];

test('uploads with nothing to show get a clear empty state, not a broken image', async ({ page }) => {
  const signed: string[] = [];
  await page.route('**/admin/api/assets', (route) => route.fulfill({ json: { assets } }));
  await page.route('**/admin/api/failures', (route) => route.fulfill({ json: { failures: [] } }));
  await page.route('**/admin/api/video-url?**', (route) => {
    const url = new URL(route.request().url());
    const assetID = url.searchParams.get('assetID')!;
    const filename = url.searchParams.get('filename') as keyof typeof EXISTING;
    signed.push(`${assetID}/${filename}`);
    return route.fulfill({ json: { url: assetID === 'exported' ? EXISTING[filename] : MISSING } });
  });

  await page.goto('/admin');
  const rows = page.locator('#assetRows tr');
  await expect(rows).toHaveCount(3);
  const [neverExported, exported, filesGone] = [rows.nth(0), rows.nth(1), rows.nth(2)];
  const renderedCell = (row: typeof rows) => row.locator('td').nth(4);
  const originalCell = (row: typeof rows) => row.locator('td').nth(3);

  // never exported: says so, and doesn't ask for a video that was never made
  await expect(neverExported.locator('td').nth(2)).toHaveText('not exported');
  await expect(renderedCell(neverExported)).toHaveText('Not exported');
  await expect(renderedCell(neverExported).locator('.thumb--empty')).toHaveCount(1);
  await renderedCell(neverExported).locator('.thumb').click();
  await expect(renderedCell(neverExported)).toHaveText('Not exported');

  // exported, files there: both thumbnails show
  await expect(renderedCell(exported).locator('img')).toHaveJSProperty('complete', true);
  expect(await renderedCell(exported).locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  expect(await originalCell(exported).locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

  // exported, files gone: no broken image, and playing says the video isn't there
  await expect(renderedCell(filesGone)).toHaveText(/No preview/);
  await expect(originalCell(filesGone)).toHaveText(/No preview/);
  await expect(page.locator('#assetRows img')).toHaveCount(2);
  await renderedCell(filesGone).locator('.thumb').click();
  await expect(renderedCell(filesGone)).toHaveText('Video not available');
  await expect(renderedCell(filesGone).locator('video')).toHaveCount(0);

  expect(signed.filter((key) => key.startsWith('never-exported/'))).toEqual(['never-exported/img001.jpg']);
});
