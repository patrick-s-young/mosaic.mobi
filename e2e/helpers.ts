import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Page, type BrowserContext } from '@playwright/test';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..');
export const CLIPS = resolve(HERE, '.clips');
const COMPOSE_FILE = process.env.E2E_COMPOSE_FILE ?? 'docker-compose-dev.yaml';
const DOCKER = process.env.DOCKER ?? 'docker';

// runs `docker compose <args>` for the stack under test
export const compose = (args: string[]): string =>
  execFileSync(DOCKER, ['compose', '-f', COMPOSE_FILE, ...args], { cwd: REPO, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });

// runs a shell command inside the backend container, which has ffmpeg and ffprobe
export const inBackend = (script: string): string => compose(['exec', '-T', 'backend', 'sh', '-c', script]).trim();

export const videoDir = (assetID: string) => `/var/lib/video/${assetID}`;

export const probe = (path: string, entries: string): string =>
  inBackend(`ffprobe -v error -show_entries ${entries} -of csv=p=0 ${path}`);

// the colour of a frame, read as one averaged pixel
export const colourAt = (path: string, seconds: number): 'red' | 'blue' | string => {
  const [r, , b] = inBackend(`ffmpeg -v error -ss ${seconds} -i ${path} -frames:v 1 -vf scale=1:1 -f rawvideo -pix_fmt rgb24 - | od -An -tu1`)
    .trim().split(/\s+/).map(Number);
  return r > b + 60 ? 'red' : b > r + 60 ? 'blue' : `rgb ${r},${b}`;
};

// Every test sends its own made-up private address, so the per-visitor rate
// limits never block a test run. nginx adds its own hop after it, and the
// backend trusts two. Private addresses are never in the location database.
export const visitorAddress = () =>
  `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${1 + Math.floor(Math.random() * 250)}`;

export const setUpVisitor = async (context: BrowserContext) => {
  await context.setExtraHTTPHeaders({ 'X-Forwarded-For': visitorAddress() });
  // the app reports to the live analytics property, so test visits must not
  await context.route(/google-analytics\.com|analytics\.google\.com|googletagmanager\.com|doubleclick\.net/, (route) => route.abort());
};

export const nav = (page: Page, label: 'UPLOAD' | 'EDIT' | 'EXPORT') =>
  page.getByRole('navigation', { name: 'Steps' }).getByRole('button', { name: label });

// the editor is ready once the first video has loaded and the controls are live
export const waitForEditor = async (page: Page) => {
  await expect(page.getByRole('img', { name: /Preview of your \d-tile mosaic/ })).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.app_ui_container--waiting')).toHaveCount(0, { timeout: 60_000 });
  await expect(nav(page, 'EDIT')).toHaveAttribute('aria-current', 'step');
};

// A prompt card in the open sheet. Every card stays in the page, just off
// screen, and Playwright counts an off-screen element as visible, so a card is
// only showing when it's in an open (not inert) sheet and in the viewport.
export const openPrompt = (page: Page, headline: string) =>
  page.locator('.popOver:not([inert]) .fileIOPrompt')
    .filter({ has: page.locator('.fileIOPrompt__headline', { hasText: headline }) });

export const expectPrompt = async (page: Page, headline: string, timeout?: number) => {
  const prompt = openPrompt(page, headline);
  await expect(prompt).toBeInViewport({ ratio: 0.9, timeout });
  return prompt;
};

// uploads a clip from the Upload sheet and returns the new asset's ID
export const uploadClip = async (page: Page, clip: string, afterPick?: () => Promise<void>) => {
  await nav(page, 'UPLOAD').click();
  await expectPrompt(page, 'UPLOAD VIDEO');
  const response = page.waitForResponse((r) => r.url().endsWith('/uploadvideo'), { timeout: 90_000 });
  await page.locator('.uploadVideo__input').setInputFiles(resolve(CLIPS, clip));
  if (afterPick) await afterPick();
  const body = await (await response).json();
  expect(body.assetID, `upload failed: ${JSON.stringify(body)}`).toBeTruthy();
  await waitForEditor(page);
  return body.assetID as string;
};
