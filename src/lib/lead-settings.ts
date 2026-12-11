import { desc, eq, sql } from 'drizzle-orm';
import { getDb } from '../db/client';
import { appSettings, leads } from '../db/schema';
import { DEFAULT_LEAD_KEYS, KEY_OK, MAX_KEY_LEN, MAX_LEAD_KEYS, type AdminLead, type LeadCount } from './lead-config';
import { bad, obj } from './validate';

export type LeadSettings = { keys: string[] };
export const DEFAULT_LEAD_SETTINGS: LeadSettings = { keys: [...DEFAULT_LEAD_KEYS] };

/** An admin's list of query keys, checked: text only, a valid key name, no repeats, 1 to 20 keys. Throws a 400 with the reason. */
export function parseLeadKeys(input: unknown): string[] {
  if (!Array.isArray(input)) throw bad('keys must be a list of query keys.');
  const keys: string[] = [];
  for (const raw of input) {
    if (typeof raw !== 'string') throw bad('Each key must be text.');
    const key = raw.trim();
    if (!key) continue;
    if (key.length > MAX_KEY_LEN) throw bad(`A key can be up to ${MAX_KEY_LEN} characters.`);
    if (!KEY_OK.test(key)) throw bad(`"${key}" is not a valid key. Use letters, digits, _ - . [ ] only, no spaces.`);
    if (!keys.includes(key)) keys.push(key);
  }
  if (keys.length === 0) throw bad('Add at least one key to track.');
  if (keys.length > MAX_LEAD_KEYS) throw bad(`Track at most ${MAX_LEAD_KEYS} keys.`);
  return keys;
}

export async function getLeadSettings(): Promise<LeadSettings> {
  const [row] = await getDb().select().from(appSettings).where(eq(appSettings.key, 'leads'));
  const v = (row?.value as { keys?: unknown } | undefined)?.keys;
  try { return { keys: parseLeadKeys(v) }; } catch { return { keys: [...DEFAULT_LEAD_KEYS] }; }
}

const TTL_MS = 15_000;
let cache: { at: number; keys: string[] } | null = null;
export function clearLeadKeysCache(): void { cache = null; }

/** The tracked keys, kept in memory for 15 seconds so a page view costs no database read. Saving the list clears it. If it cannot be read the defaults apply. */
export async function getLeadKeys(): Promise<string[]> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.keys;
  try {
    const { keys } = await getLeadSettings();
    cache = { at: Date.now(), keys };
    return keys;
  } catch { return [...DEFAULT_LEAD_KEYS]; }
}

export async function saveLeadSettings(input: unknown, actorEmail: string): Promise<LeadSettings> {
  const value: LeadSettings = { keys: parseLeadKeys(obj(input).keys) };
  await getDb().insert(appSettings).values({ key: 'leads', value, updatedBy: actorEmail })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedBy: actorEmail, updatedAt: new Date() } });
  clearLeadKeysCache();
  return value;
}

export const LEADS_LIST_MAX = 500;

/** The newest leads, for the admin list, and how many there are in all. */
export async function listLeadsAdmin(): Promise<{ rows: AdminLead[]; total: number }> {
  const db = getDb();
  const [rows, [{ n }]] = await Promise.all([
    db.select().from(leads).orderBy(desc(leads.createdAt)).limit(LEADS_LIST_MAX),
    db.select({ n: sql<number>`count(*)::int` }).from(leads),
  ]);
  return { rows: rows.map(r => ({ id: r.id, createdAt: r.createdAt.toISOString(), path: r.path, params: r.params })), total: n };
}

/** For each key: the values leads carried and how many leads had each (top 20). Counts every lead, not just the listed ones. */
export async function leadCountsByKey(keys: string[]): Promise<Record<string, LeadCount[]>> {
  const db = getDb();
  const out = await Promise.all(keys.map(async key => {
    const r = await db.select({ value: sql<string>`${leads.params} ->> ${key}`, count: sql<number>`count(*)::int` }).from(leads)
      .where(sql`${leads.params} ? ${key}`).groupBy(sql`1`).orderBy(sql`2 desc`, sql`1`).limit(20); // by column position: the key is a bound parameter, so repeating the expression would not match
    return [key, r.map(x => ({ value: x.value, count: x.count }))] as const;
  }));
  return Object.fromEntries(out);
}
