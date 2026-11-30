import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { CLIPS, inBackend, videoDir, visitorAddress } from '../helpers';

// requests sent straight to the API, the way a script rather than the app might
test.describe('API', () => {
  const headers = () => ({ 'X-Forwarded-For': visitorAddress() });
  const clip = () => ({ name: 'sound6.mp4', mimeType: 'video/mp4', buffer: readFileSync(resolve(CLIPS, 'sound6.mp4')) });

  test('the backend reports healthy, and the health check is not public', async ({ request }) => {
    expect(JSON.parse(inBackend('wget -q -O - http://127.0.0.1:3001/health'))).toEqual({ status: 'ok' });
    const publicHealth = await request.get('/health');
    expect(await publicHealth.text()).not.toContain('"status"');
  });

  test('rejects an export request the app would never send', async ({ request }) => {
    const response = await request.get('/render/mosaic?assetID=../etc&numTiles=4&currentScrubberFrame=img011.jpg', { headers: headers() });
    expect(response.status()).toBe(400);
    expect(await response.json()).toMatchObject({ stage: 'render', reason: 'invalid_request' });
  });

  test('rejects an upload with no file', async ({ request }) => {
    const response = await request.post('/uploadvideo', { headers: headers() });
    expect(response.status()).toBe(400);
    expect(await response.json()).toMatchObject({ reason: 'no_file' });
  });

  test('rejects an invalid trim start', async ({ request }) => {
    const response = await request.post('/uploadvideo', { headers: headers(), multipart: { trimStart: 'abc', myFile: clip() } });
    expect(response.status()).toBe(400);
    expect(await response.json()).toMatchObject({ reason: 'invalid_request' });
  });

  test('rejects a trim start too close to the end', async ({ request }) => {
    const response = await request.post('/uploadvideo', { headers: headers(), multipart: { trimStart: '5', myFile: clip() } });
    expect(response.status()).toBe(422);
    expect(await response.json()).toMatchObject({ reason: 'too_short' });
  });

  test('records the country of an upload from the database in the image, not an outside service', async ({ request }) => {
    // a public address (Google's DNS), so it's in the database; private ones never are
    const response = await request.post('/uploadvideo', { headers: { 'X-Forwarded-For': '8.8.8.8' }, multipart: { trimStart: '0', myFile: clip() } });
    expect(response.status()).toBe(200);
    const { assetID } = await response.json();
    const manifest = JSON.parse(inBackend(`cat ${videoDir(assetID)}/manifest.json`));
    expect(manifest.location).toEqual({ country: 'United States', region: null, city: null });
  });

  test('limits uploads per visitor, before reading the file', async ({ request }) => {
    const visitor = { 'X-Forwarded-For': visitorAddress() };
    const statuses: number[] = [];
    for (let i = 0; i < 13; i++) statuses.push((await request.post('/uploadvideo', { headers: visitor })).status());
    expect(statuses.slice(0, 12).every((s) => s === 400)).toBe(true);
    expect(statuses[12]).toBe(429);
    const limited = await request.post('/uploadvideo', { headers: visitor, multipart: { myFile: clip() } });
    expect(limited.status()).toBe(429);
    expect(Number(limited.headers()['retry-after'])).toBeGreaterThan(0);
    // another visitor is unaffected
    expect((await request.post('/uploadvideo', { headers: headers() })).status()).toBe(400);
  });
});
