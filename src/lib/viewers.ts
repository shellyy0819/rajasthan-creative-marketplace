import { and, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { getDb } from '../db/client';
import { productViewers, products } from '../db/schema';
import { VIEWERS_HOT_AFTER, VIEWING_WINDOW_MS } from './viewers-shared';

const isFkViolation = (e: unknown) => [e, (e as { cause?: unknown } | null)?.cause].some(x => (x as { code?: string } | null)?.code === '23503');

/**
 * Marks this visitor as looking at the product now. Unknown and unpublished products are ignored.
 * Callers have already dropped bots and admins: this function does not know who is looking.
 */
export async function recordViewing(e: { productId: string; actor: string }, now = new Date()): Promise<'recorded' | 'ignored'> {
  const db = getDb();
  const [p] = await db.select({ status: products.status }).from(products).where(eq(products.id, e.productId));
  if (p?.status !== 'APPROVED') return 'ignored';
  try {
    await db.insert(productViewers).values({ productId: e.productId, actor: e.actor, seenAt: now })
      .onConflictDoUpdate({ target: [productViewers.productId, productViewers.actor], set: { seenAt: now } });
    // Sweep this product's rows that are long past the window, so the table stays as small as the crowd.
    await db.delete(productViewers).where(and(eq(productViewers.productId, e.productId), lt(productViewers.seenAt, new Date(now.getTime() - 10 * VIEWING_WINDOW_MS))));
    return 'recorded';
  } catch (err) { if (isFkViolation(err)) return 'ignored'; throw err; } // product deleted after the check
}

/**
 * For each of the products asked about that is published and has MORE than VIEWERS_HOT_AFTER visitors in the window, how many.
 * Products at or under the line are left out on purpose: this is public, and a small number would point at individuals.
 */
export async function viewersNow(productIds: string[], now = new Date()): Promise<Record<string, number>> {
  if (productIds.length === 0) return {};
  const since = new Date(now.getTime() - VIEWING_WINDOW_MS);
  const n = sql<number>`count(*)`.mapWith(Number);
  const rows = await getDb().select({ productId: productViewers.productId, n })
    .from(productViewers).innerJoin(products, eq(products.id, productViewers.productId))
    .where(and(inArray(productViewers.productId, productIds), gte(productViewers.seenAt, since), eq(products.status, 'APPROVED')))
    .groupBy(productViewers.productId)
    .having(sql`count(*) > ${VIEWERS_HOT_AFTER}`);
  return Object.fromEntries(rows.map(r => [r.productId, r.n]));
}
