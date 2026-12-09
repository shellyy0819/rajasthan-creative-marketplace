import { and, eq, gte, sql } from 'drizzle-orm';
import { getDb } from '../db/client';
import { productDwell, products } from '../db/schema';

/** Pages that report time on a product. A new page needs a new value here and in the product_dwell_page_valid check. */
export const DWELL_PAGES = ['product'] as const;
export type DwellPage = (typeof DWELL_PAGES)[number];

/** One report is the visible seconds since the last one; a longer stretch is a tab left open, so it is clipped rather than believed. */
export const MAX_REPORT_SECONDS = 1800;
/** The most one visitor can add to one product on one day. */
export const MAX_DAY_SECONDS = 7200;

const isFkViolation = (e: unknown) => [e, (e as { cause?: unknown } | null)?.cause].some(x => (x as { code?: string } | null)?.code === '23503');

/**
 * Adds a visit's visible seconds to this visitor's row for the product, page and day. Unknown and unpublished products are ignored.
 * Callers have already dropped bots and admins: this function does not know who is looking.
 */
export async function recordDwell(
  e: { productId: string; page: DwellPage; actor: string; seconds: number },
  now = new Date(),
): Promise<'recorded' | 'ignored'> {
  const seconds = Math.min(MAX_REPORT_SECONDS, Math.floor(e.seconds));
  if (!(seconds > 0)) return 'ignored';
  const db = getDb();
  const [p] = await db.select({ status: products.status }).from(products).where(eq(products.id, e.productId));
  if (p?.status !== 'APPROVED') return 'ignored';
  const day = now.toISOString().slice(0, 10);
  try {
    await db.insert(productDwell).values({ productId: e.productId, page: e.page, actor: e.actor, day, seconds: Math.min(seconds, MAX_DAY_SECONDS) })
      .onConflictDoUpdate({
        target: [productDwell.productId, productDwell.page, productDwell.actor, productDwell.day],
        set: { seconds: sql`least(${productDwell.seconds} + ${seconds}, ${MAX_DAY_SECONDS})`, visits: sql`${productDwell.visits} + 1`, updatedAt: now },
      });
    return 'recorded';
  } catch (err) { if (isFkViolation(err)) return 'ignored'; throw err; } // product deleted after the check
}

export type DwellStats = {
  /** Visitor-days: the visitor id changes every UTC day, so one person on three days counts three times. */
  visitors: number;
  /** Times a visitor left the page after viewing it. */
  visits: number;
  totalSeconds: number;
  /** Total divided by visitors, rounded to whole seconds. */
  avgSeconds: number;
};
export type DwellByPage = Partial<Record<DwellPage, DwellStats>>;

/** Per product, then per page: how many visitors spent time, how many visits, and how long. Covers the last `days` UTC days, today included. */
export async function dwellByProduct({ days, now = new Date() }: { days: number; now?: Date }): Promise<Map<string, DwellByPage>> {
  const firstDay = new Date(now.getTime() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  const rows = await getDb().select({
    productId: productDwell.productId, page: productDwell.page,
    visitors: sql<number>`count(*)`.mapWith(Number),
    visits: sql<number>`sum(${productDwell.visits})`.mapWith(Number),
    totalSeconds: sql<number>`sum(${productDwell.seconds})`.mapWith(Number),
  }).from(productDwell).where(and(gte(productDwell.day, firstDay))).groupBy(productDwell.productId, productDwell.page);
  const out = new Map<string, DwellByPage>();
  for (const r of rows) {
    const stats: DwellStats = { visitors: r.visitors, visits: r.visits, totalSeconds: r.totalSeconds, avgSeconds: Math.round(r.totalSeconds / r.visitors) };
    out.set(r.productId, { ...out.get(r.productId), [r.page as DwellPage]: stats });
  }
  return out;
}

/** "45s", "3m 05s", "1h 02m": short enough for a table cell. */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, '0')}s`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}
