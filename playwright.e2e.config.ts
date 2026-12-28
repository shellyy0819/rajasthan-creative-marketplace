import { defineConfig } from '@playwright/test';
import { E2E_ORIGIN, E2E_PORT, e2eDatabaseUrls } from './tests-e2e/support/env';

// Real-browser end-to-end tests (npm run test:e2e). Needs `npx playwright install chromium` once and the local Postgres container (npm run db:up).
// They start their own `next dev` on port 3100 against a throwaway database, rajasthan_e2e, on the same local server as .env.local's DATABASE_URL:
// never the dev database, never port 3000. The global setup creates and migrates that database; the specs seed and delete their own e2e-*@example.test rows.
const { e2e } = e2eDatabaseUrls();
process.env.E2E_DATABASE_URL = e2e; // the specs read it; workers inherit it

export default defineConfig({
  testDir: './tests-e2e',
  testMatch: '**/*.spec.ts',
  globalSetup: './tests-e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  outputDir: 'node_modules/.cache/playwright-e2e',
  use: { baseURL: E2E_ORIGIN, browserName: 'chromium', actionTimeout: 20_000, navigationTimeout: 60_000, trace: 'off' },
  webServer: {
    // rm -rf .next: a fresh build directory every run (a stale one once sent the dev server into a reload loop). This worktree's .next only; nothing else uses it.
    command: `rm -rf .next && npx next dev -p ${E2E_PORT}`,
    // Not /api/health: that needs the database, which the global setup only creates after the server is up.
    url: `${E2E_ORIGIN}/api/auth/providers`,
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: process.env.E2E_SERVER_LOG ? 'pipe' : 'ignore', // E2E_SERVER_LOG=1 shows the dev server's own output
    stderr: 'pipe',
    env: {
      DATABASE_URL: e2e,
      NEXTAUTH_URL: E2E_ORIGIN,
      NEXT_PUBLIC_SITE_URL: E2E_ORIGIN,
      DASHBOARD_URL: '',
      COOKIE_DOMAIN: '',
      NODE_ENV: 'development',
    },
  },
});
