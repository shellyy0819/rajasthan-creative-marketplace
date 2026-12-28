import path from 'node:path';
import { chromium } from '@playwright/test';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { cleanup, closeDb, createProduct, createUser } from './support/db';
import { E2E_DB, E2E_ORIGIN, e2eDatabaseUrls } from './support/env';
import { signIn } from './support/session';

/**
 * `next dev` compiles each page on its first visit and reloads the browser when it is done, so the first test to open a page would race that reload.
 * Visiting every page the specs use once, before they start, moves the compiling here. Uses its own e2e-warm* rows and removes them.
 */
async function warmUp() {
  await cleanup();
  const seller = await createUser({ email: 'e2e-warm-seller@example.test', name: 'E2E Warm Seller', role: 'seller', analytics: true });
  const admin = await createUser({ email: 'e2e-warm-admin@example.test', name: 'E2E Warm Admin', role: 'admin' });
  await createProduct({ id: 'e2e-warm-p', sellerId: seller.id, name: 'E2E Warm Pot', createdDaysAgo: 20 });
  const browser = await chromium.launch();
  try {
    for (const [user, urls] of [
      [seller, ['/dashboard/posts', '/dashboard/analysis', '/dashboard/analysis']],
      [admin, ['/dashboard/users', `/dashboard/analysis?seller=${seller.id}`, '/dashboard/users']],
    ] as const) {
      const ctx = await browser.newContext();
      await signIn(ctx, user);
      const page = await ctx.newPage();
      for (const url of urls) {
        await page.goto(E2E_ORIGIN + url, { timeout: 120_000 });
        await page.waitForLoadState('networkidle', { timeout: 120_000 });
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
    await cleanup();
    await closeDb();
  }
}

/** Creates the throwaway rajasthan_e2e database on the local server when it is missing, then applies every migration (a no-op when up to date). */
export default async function globalSetup() {
  const { e2e, maintenance } = e2eDatabaseUrls();
  const admin = postgres(maintenance, { max: 1, onnotice: () => {} });
  try {
    const found = await admin`select 1 from pg_database where datname = ${E2E_DB}`;
    if (found.length === 0) await admin.unsafe(`create database ${E2E_DB}`);
  } finally { await admin.end(); }

  const client = postgres(e2e, { max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(client), { migrationsFolder: path.resolve(process.cwd(), 'drizzle') });
  } finally { await client.end(); }

  await warmUp();
}
