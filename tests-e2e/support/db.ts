import postgres from 'postgres';

// Seeding and cleanup for the e2e specs, straight SQL on the throwaway rajasthan_e2e database. Every row made here is named e2e-* (users by email
// e2e-*@example.test, listings by id e2e-*), so cleanup() can remove exactly what the specs created and nothing else.
const url = process.env.E2E_DATABASE_URL;
if (!url) throw new Error('E2E_DATABASE_URL is not set: run the specs through playwright.e2e.config.ts (npm run test:e2e).');
const host = new URL(url).hostname;
if (host !== 'localhost' && host !== '127.0.0.1') throw new Error(`BLOCKED: refusing a non-local database host (${host}).`);

export const db = postgres(url, { max: 4, onnotice: () => {} });

export type E2eUser = { id: string; email: string; name: string };

const DAY_MS = 86_400_000;
/** The UTC calendar day `n` days before today, as YYYY-MM-DD. */
export const dayAgo = (n: number, now = new Date()): string => new Date(now.getTime() - n * DAY_MS).toISOString().slice(0, 10);
/** Noon UTC on that day: a stable timestamp for created_at that lands on the intended UTC day whatever the time zone. */
const noon = (day: string) => `${day}T12:00:00Z`;

export async function createUser(o: { email: string; name: string; role?: 'seller' | 'admin'; analytics?: boolean }): Promise<E2eUser> {
  const [u] = await db`insert into users (email, name) values (${o.email}, ${o.name}) returning id`;
  if (o.role) {
    await db`insert into user_roles (user_id, role_id) values (${u.id}, ${o.role === 'seller' ? 1 : 2})`;
    if (o.role === 'seller') {
      await db`insert into seller_profiles (user_id, display_name, onboarded_at, analytics_enabled) values (${u.id}, ${o.name}, now(), ${o.analytics ?? false})`;
    }
  }
  return { id: u.id, email: o.email, name: o.name };
}

/** A product of the seller, created `createdDaysAgo` UTC days ago (that moves the seller's coverage start). */
export async function createProduct(o: { id: string; sellerId: string; name: string; status?: 'APPROVED' | 'DRAFT' | 'ARCHIVED'; createdDaysAgo?: number }): Promise<string> {
  const created = noon(dayAgo(o.createdDaysAgo ?? 0));
  await db`insert into products (id, name, category, city_id, description, stock, status, seller_id, created_at, updated_at)
    values (${o.id}, ${o.name}, 'Pottery', (select id from cities where slug = 'jaipur'), 'An e2e test product.', 5, ${o.status ?? 'APPROVED'}, ${o.sellerId}, ${created}, ${created})`;
  return o.id;
}

export async function createWorkshop(o: { id: string; hostId: string; hostName: string; title: string; status?: 'APPROVED' | 'DRAFT' | 'ARCHIVED'; createdDaysAgo?: number }): Promise<string> {
  const created = noon(dayAgo(o.createdDaysAgo ?? 0));
  await db`insert into workshops (id, title, type, price_paise, city_id, venue, description, status, host_id, host_name, starts_at, created_at, updated_at)
    values (${o.id}, ${o.title}, 'FREE', 0, (select id from cities where slug = 'jaipur'), 'E2E Studio', 'An e2e test workshop.', ${o.status ?? 'APPROVED'}, ${o.hostId}, ${o.hostName}, now() + interval '30 days', ${created}, ${created})`;
  return o.id;
}

export type EventSeed = { type: string; actor: string; daysAgo: number };

/** Event rows for a product (product_events) or a workshop (workshop_events). The (listing, type, actor, day) key is unique, like the real recorder's. */
export async function addEvents(kind: 'product' | 'workshop', listingId: string, events: EventSeed[]): Promise<void> {
  for (const e of events) {
    if (kind === 'product') await db`insert into product_events (product_id, type, actor, day) values (${listingId}, ${e.type}, ${e.actor}, ${dayAgo(e.daysAgo)}::date)`;
    else await db`insert into workshop_events (workshop_id, type, actor, day) values (${listingId}, ${e.type}, ${e.actor}, ${dayAgo(e.daysAgo)}::date)`;
  }
}

export async function addLike(productId: string, actor: string, daysAgo: number): Promise<void> {
  await db`insert into product_likes (product_id, actor, created_at) values (${productId}, ${actor}, ${noon(dayAgo(daysAgo))})`;
}

export async function addDwell(productId: string, actor: string, daysAgo: number, seconds: number): Promise<void> {
  await db`insert into product_dwell (product_id, page, actor, day, seconds) values (${productId}, 'product', ${actor}, ${dayAgo(daysAgo)}::date, ${seconds})`;
}

export async function setAnalytics(userId: string, on: boolean): Promise<void> {
  await db`update seller_profiles set analytics_enabled = ${on} where user_id = ${userId}`;
}

export async function analyticsFlag(userId: string): Promise<boolean> {
  const [r] = await db`select analytics_enabled from seller_profiles where user_id = ${userId}`;
  return r?.analytics_enabled === true;
}

/** Deletes everything the specs created: listings (their events, likes and dwell go with them), then the users (profiles and roles go with them). */
export async function cleanup(): Promise<void> {
  await db`delete from products where id like 'e2e-%'`;
  await db`delete from workshops where id like 'e2e-%'`;
  await db`delete from users where email like 'e2e-%@example.test'`;
}

/** What is left of the specs' data, for the final sanity check (empty after cleanup). */
export async function leftovers(): Promise<string[]> {
  const rows = await db`
    select 'user ' || email as r from users where email like 'e2e-%@example.test'
    union all select 'product ' || id from products where id like 'e2e-%'
    union all select 'workshop ' || id from workshops where id like 'e2e-%'`;
  return rows.map(r => r.r as string);
}

export const closeDb = () => db.end();
