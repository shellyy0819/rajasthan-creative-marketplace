import { and, eq, inArray } from 'drizzle-orm';
import { unstable_cache } from 'next/cache';
import { getDb } from '../db/client';
import { productsQuery, toProduct } from '../db/mappers';
import { appSettings, products } from '../db/schema';
import { bad } from './validate';
import type { Product } from './types';

/** The most products an admin can pick, and how many of them the home page's Christmas Finds block shows (the /trending page shows them all). */
export const MAX_CHRISTMAS_FINDS = 24;
export const HOME_CHRISTMAS_FINDS = 6;
/** The cache tag of the home block's list, cleared when the picks are saved. */
export const CHRISTMAS_FINDS_TAG = 'christmas-finds';
const KEY = 'christmas-finds';

/** The picked product ids in the admin's order; `[]` when nothing was saved or the stored value is not a list of text. */
export async function getChristmasFindIds(): Promise<string[]> {
  const [row] = await getDb().select().from(appSettings).where(eq(appSettings.key, KEY));
  const v = (row?.value as { ids?: unknown } | undefined)?.ids;
  return Array.isArray(v) && v.every(x => typeof x === 'string') ? (v as string[]) : [];
}

/** Saves the picks: a list of up to 24 different ids of published products, in the order to show them. Anything else is a 400 and nothing is saved. */
export async function saveChristmasFindIds(input: unknown, actorEmail: string): Promise<string[]> {
  if (!Array.isArray(input)) throw bad('ids must be a list of product ids.');
  if (input.some(x => typeof x !== 'string' || !x.trim())) throw bad('Every id must be a product id.');
  const ids = input as string[];
  if (new Set(ids).size !== ids.length) throw bad('A product can be picked only once.');
  if (ids.length > MAX_CHRISTMAS_FINDS) throw bad(`Pick at most ${MAX_CHRISTMAS_FINDS} products.`);
  if (ids.length) {
    const live = await getDb().select({ id: products.id }).from(products).where(and(inArray(products.id, ids), eq(products.status, 'APPROVED')));
    const liveIds = new Set(live.map(r => r.id));
    const missing = ids.filter(id => !liveIds.has(id));
    if (missing.length) throw bad(`Not a published product: ${missing.join(', ')}.`);
  }
  await getDb().insert(appSettings).values({ key: KEY, value: { ids }, updatedBy: actorEmail })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: { ids }, updatedBy: actorEmail, updatedAt: new Date() } });
  return ids;
}

/** The picked products that are still published, in the admin's order, at most `limit`. A product archived or deleted since it was picked is skipped. */
export async function listChristmasFinds(limit = MAX_CHRISTMAS_FINDS): Promise<Product[]> {
  const ids = await getChristmasFindIds();
  if (!ids.length) return [];
  const rows = await productsQuery(getDb()).where(and(inArray(products.id, ids), eq(products.status, 'APPROVED')));
  const byId = new Map(rows.map(r => [r.p.id, toProduct(r)]));
  return ids.map(id => byId.get(id)).filter((p): p is Product => !!p).slice(0, limit);
}

/** The home block's list, kept for a few minutes and shared by every visitor; saving the picks clears it by its tag. */
export const getHomeChristmasFinds = unstable_cache(() => listChristmasFinds(HOME_CHRISTMAS_FINDS), ['home-christmas-finds'], { revalidate: 300, tags: [CHRISTMAS_FINDS_TAG] });
