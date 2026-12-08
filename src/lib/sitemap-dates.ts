import { eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { products, workshops } from '../db/schema';

/** When each published product and workshop last changed, by id: for the sitemap's lastmod. */
export async function listListingModified(): Promise<{ products: Map<string, Date>; workshops: Map<string, Date> }> {
  const db = getDb();
  const [p, w] = await Promise.all([
    db.select({ id: products.id, at: products.updatedAt }).from(products).where(eq(products.status, 'APPROVED')),
    db.select({ id: workshops.id, at: workshops.updatedAt }).from(workshops).where(eq(workshops.status, 'APPROVED')),
  ]);
  return { products: new Map(p.map(r => [r.id, r.at])), workshops: new Map(w.map(r => [r.id, r.at])) };
}

/** The newest of some dates, or undefined when there are none (so a sitemap entry can leave lastModified out rather than guess). */
export function latest(dates: (Date | undefined)[]): Date | undefined {
  const real = dates.filter((d): d is Date => !!d);
  return real.length ? new Date(Math.max(...real.map(d => d.getTime()))) : undefined;
}
