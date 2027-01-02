import fs from 'node:fs';
import path from 'node:path';

// Settings shared by the Playwright config, the global setup and the specs. Nothing here prints or stores a secret.
export const E2E_PORT = 3100;
export const E2E_ORIGIN = `http://localhost:${E2E_PORT}`;
export const E2E_DB = 'rajasthan_e2e';
/** The e2e dev server's own build folder (git-ignored), so the regular .next is never wiped or shared. */
export const E2E_DIST_DIR = '.next-e2e';

/** Reads .env.local (git-ignored) into process.env without overriding what is already set. */
export function loadLocalEnv(): void {
  const file = path.resolve(process.cwd(), '.env.local');
  if (fs.existsSync(file)) process.loadEnvFile(file);
}

/**
 * The database URL the e2e server and the specs use: the local server from DATABASE_URL, with only the database name changed to rajasthan_e2e.
 * Refuses (throws) when that URL is not on this machine, so a real database can never be reached by mistake.
 */
export function e2eDatabaseUrls(): { e2e: string; maintenance: string } {
  loadLocalEnv();
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error('DATABASE_URL is not set (put the local database URL in .env.local).');
  const u = new URL(raw);
  if (u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') throw new Error(`BLOCKED: the e2e tests only run against a local database, not ${u.hostname}.`);
  const withDb = (name: string) => { const c = new URL(raw); c.pathname = `/${name}`; return c.toString(); };
  return { e2e: withDb(E2E_DB), maintenance: withDb('postgres') };
}

export function e2eSecret(): string {
  loadLocalEnv();
  const s = process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error('NEXTAUTH_SECRET is not set (put it in .env.local).');
  return s;
}
