import { defineConfig, devices } from '@playwright/test';

/**
 * E2E runs against already-running apps:
 *   local dev:  pnpm dev           → CANDIDATE_URL=http://localhost:5174  ADMIN_URL=http://localhost:5174/admin
 *   CI/compose: docker-compose.prod → CANDIDATE_URL=http://exam.localhost:8080 ADMIN_URL=http://exam.localhost:8080/admin
 * Demo accounts come from the seed (SEED_DEMO=true).
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  globalSetup: './e2e/global-setup.ts',
  use: {
    ...devices['Desktop Chrome'],
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'en-US',
    timezoneId: 'Asia/Tehran',
    // Tests run with reduced motion (deterministic, screenshots show the finished page); e2e/landing.spec.ts
    // switches motion on for its own animation test.
    reducedMotion: 'reduce',
  },
});
