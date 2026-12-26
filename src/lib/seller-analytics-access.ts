import { eq, sql } from 'drizzle-orm';
import { getDb, type Q } from '../db/client';
import { sellerProfiles, users } from '../db/schema';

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
