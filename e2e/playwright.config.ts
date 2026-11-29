import { defineConfig, devices } from '@playwright/test';

/**
 * Run via `pnpm e2e` (scripts/run.mjs), which starts the servers and sets the E2E_* environment.
 * The tests share one DB and one open window, so they run sequentially.
 */
export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  outputDir: './test-results',
  use: {
    ...devices['Desktop Chrome'],
    locale: 'lt-LT',
    timezoneId: 'Europe/Vilnius',
    trace: 'off',
    screenshot: 'only-on-failure',
    headless: process.env.E2E_HEADED !== '1',
  },
  projects: [
    { name: 'main', testIgnore: /turnstile-fail\.spec\.ts/ },
    // The API is started with the Turnstile "always fails" secret (see scripts/run.mjs).
    { name: 'turnstile-fail', testMatch: /turnstile-fail\.spec\.ts/ },
  ],
});
