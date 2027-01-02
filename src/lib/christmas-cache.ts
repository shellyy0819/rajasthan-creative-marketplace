import { eq, sql } from 'drizzle-orm';
import { getDb } from '../db/client';
import { appSettings } from '../db/schema';

/** The cache tag of the Christmas room's painting list, cleared with the version below by the admin's "Refresh paintings". */
export const PAINTINGS_TAG = 'christmas-paintings';
const KEY = 'christmas-paintings';

/** A counter the admin bumps to make every visitor's saved paintings count as stale (0 until the first refresh). Visitors' browsers drop what they kept under another number. */
export async function getPaintingsVersion(): Promise<number> {
  const [row] = await getDb().select().from(appSettings).where(eq(appSettings.key, KEY));
  const v = (row?.value as { version?: unknown } | undefined)?.version;
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0;
}

/** Adds one to the counter (atomically, so two admins clicking at once both count) and returns the new number. */
export async function bumpPaintingsVersion(actorEmail: string): Promise<number> {
  const [row] = await getDb().insert(appSettings).values({ key: KEY, value: { version: 1 }, updatedBy: actorEmail })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value: sql`jsonb_build_object('version', coalesce((${appSettings.value}->>'version')::int, 0) + 1)`, updatedBy: actorEmail, updatedAt: new Date() },
    }).returning({ value: appSettings.value });
  return (row.value as { version: number }).version;
}
