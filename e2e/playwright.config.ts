import { defineConfig, devices } from '@playwright/test';

// End-to-end tests against the running docker compose stack (docker compose
// -f docker-compose-dev.yaml up --build -d). See e2e/README.md.
export default defineConfig({
  testDir: './tests',
  // one backend and one FFmpeg queue, so the tests take turns
  workers: 1,
  fullyParallel: false,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  globalSetup: './global-setup.ts',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // E2E_CHANNEL=chrome uses an installed Chrome instead of Playwright's Chromium
    channel: process.env.E2E_CHANNEL || undefined
  },
  projects: [
    // the app is made for phones: an iPhone-sized touch screen, in Chromium
    { name: 'phone', use: { ...devices['iPhone 13'], browserName: 'chromium' } }
  ]
});
