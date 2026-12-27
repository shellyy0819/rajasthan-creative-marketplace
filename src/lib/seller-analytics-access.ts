import { and, eq, isNull, sql } from 'drizzle-orm';
import { getDb, type Q } from '../db/client';
import { ROLE_ID, normEmail } from '../db/people';
import { sellerProfiles, userRoles, users } from '../db/schema';
import type { StaffUser } from './authz';

export type AnalyticsAccess = { enabled: boolean; hasListing: boolean; allowed: boolean };

/**
 * May this account open the seller Analytics tab? Needs an active, not-deleted account whose seller profile has the admin's flag on, and at
 * least one listing that is or was public (Approved or Archived, not Draft-only).
 */
export async function analyticsAccessFor(userId: string): Promise<AnalyticsAccess> {
  const [r] = await getDb().select({
    accountOk: sql<boolean>`(${users.active} and ${users.deletedAt} is null)`,
    enabled: sellerProfiles.analyticsEnabled,
    hasListing: sql<boolean>`(exists (select 1 from products p where p.seller_id = ${sellerProfiles.userId} and p.status in ('APPROVED', 'ARCHIVED')) or exists (select 1 from workshops w where w.host_id = ${sellerProfiles.userId} and w.status in ('APPROVED', 'ARCHIVED')))`,
  }).from(users).innerJoin(sellerProfiles, eq(sellerProfiles.userId, users.id)).where(eq(users.id, userId));
  if (!r) return { enabled: false, hasListing: false, allowed: false };
  return { enabled: r.enabled, hasListing: r.hasListing, allowed: r.accountOk && r.enabled && r.hasListing };
}

/** Admin switch. Does nothing for a user without a seller profile. Pass a transaction as q to make it part of one. */
export async function setAnalyticsEnabled(userId: string, on: boolean, q: Q = getDb()): Promise<void> {
  await q.update(sellerProfiles).set({ analyticsEnabled: on }).where(eq(sellerProfiles.userId, userId));
}

export type AnalyticsTarget = { sellerId: string; preview: boolean };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Does this live (not deleted) account hold the seller role right now? The session's role can be stale, and the analytics flag survives role removal. */
async function holdsSellerRole(userId: string): Promise<boolean> {
  const [r] = await getDb().select({ id: users.id }).from(users)
    .innerJoin(userRoles, and(eq(userRoles.userId, users.id), eq(userRoles.roleId, ROLE_ID.seller)))
    .where(and(eq(users.id, userId), isNull(users.deletedAt)));
  return !!r;
}

/** The signed-in person's own id, when they hold the seller role and may open Analysis. Never throws on a missing row. */
async function ownAllowedId(user: StaffUser): Promise<string | null> {
  const [u] = await getDb().select({ id: users.id }).from(users).where(and(sql`lower(${users.email}) = ${normEmail(user.email)}`, isNull(users.deletedAt)));
  if (!u || !(await holdsSellerRole(u.id))) return null;
  return (await analyticsAccessFor(u.id)).allowed ? u.id : null;
}

/**
 * Whose analytics the Analysis page may show to this person, or null (the page is then a 404 and runs no report query).
 * - A seller (or an admin who is also a seller, with no ?seller=) gets their own id: they must hold the seller role AND be allowed (flag on, a live listing).
 *   The id always comes from the session, never from the URL: a seller's ?seller= is ignored.
 * - An admin with ?seller= gets a preview of that seller: the value must be a uuid string for an existing, not-deleted account that holds the seller role.
 *   A preview ignores the flag and the draft-only rule.
 */
export async function resolveAnalyticsTarget(user: StaffUser, sellerParam: unknown): Promise<AnalyticsTarget | null> {
  if (user.role === 'admin' && sellerParam !== undefined) {
    if (typeof sellerParam !== 'string' || !UUID_RE.test(sellerParam)) return null;
    return (await holdsSellerRole(sellerParam)) ? { sellerId: sellerParam, preview: true } : null;
  }
  const id = await ownAllowedId(user);
  return id ? { sellerId: id, preview: false } : null;
}

/** Should a seller's dashboard tabs show Analysis? Same rule as the page itself; admins reach analytics from the Users page instead. */
export async function showAnalysisTab(user: StaffUser): Promise<boolean> {
  return user.role === 'seller' && (await ownAllowedId(user)) !== null;
}
