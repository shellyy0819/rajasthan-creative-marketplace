import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { getDb, type Q, type Tx } from '../db/client';
import { ROLE_ID, ensureSellerProfile, ensureUser, normEmail, tombstoneEmail, type StoredRole } from '../db/people';
import { cities, products, sellerProfiles, userArchive, userRoles, users, workshops } from '../db/schema';
import { roleFor } from './authz';
import { canonicalCategory } from './categories';
import { resolveCityInput } from './cities';
import { ApiError } from './errors';
import {
  CONTACT_METHOD_VALUES, isHttpUrl, validateCategory, validateContactMethods, validateLogoUrl, validateWebsite, validateWhatsapp,
  type FieldResult,
} from './onboarding-validate';
import { setAnalyticsEnabled } from './seller-analytics-access';
import { isOwnLogoUrl, storageConfig } from './storage';
import type { AdminUser, ContactMethod, SellerProfile, UserImpact } from './types';
import { EMAIL_RE, bad, obj, optionalEmail, optionalPhone, optionalText, pick, text } from './validate';
import { invalidateWorkshops } from './workshop-cache';

const ASSIGNABLE: readonly StoredRole[] = ['seller', 'admin'];
/** Serialises every change that can affect who is an admin, so two admins cannot remove each other at the same time. */
const lockAdmins = (tx: Tx) => tx.execute(sql`select pg_advisory_xact_lock(hashtext('rr_admin_guard'))`);
const LAST_ADMIN = () => new ApiError(409, 'At least one active admin is required.');

const cols = {
  id: users.id, email: users.email, name: users.name, active: users.active, createdAt: users.createdAt,
  roles: sql<string[]>`coalesce((select array_agg(r.name order by r.name) from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = users.id), '{}')`,
  products: sql<number>`(select count(*) from products p where p.seller_id = users.id)`.mapWith(Number),
  workshops: sql<number>`(select count(*) from workshops w where w.host_id = users.id)`.mapWith(Number),
  orders: sql<number>`(select count(*) from orders o where o.user_id = users.id)`.mapWith(Number),
  bookings: sql<number>`(select count(*) from bookings b where b.user_id = users.id)`.mapWith(Number),
  analyticsAccess: sql<boolean>`coalesce((select sp.analytics_enabled from seller_profiles sp where sp.user_id = users.id), false)`,
};
const toAdminUser = (r: { id: string; email: string; name: string; active: boolean; createdAt: Date; roles: string[]; products: number; workshops: number; orders: number; bookings: number; analyticsAccess: boolean }): AdminUser =>
  ({ ...r, roles: r.roles as AdminUser['roles'], createdAt: r.createdAt.toISOString() });

export async function listUsers(): Promise<AdminUser[]> {
  const rows = await getDb().select(cols).from(users).where(isNull(users.deletedAt)).orderBy(sql`lower(${users.email})`);
  return rows.map(toAdminUser);
}
async function loadUser(tx: Tx | ReturnType<typeof getDb>, id: string): Promise<AdminUser> {
  const [row] = await tx.select(cols).from(users).where(and(eq(users.id, id), isNull(users.deletedAt)));
  if (!row) throw new ApiError(404, 'User not found.');
  return toAdminUser(row);
}

function parseRoles(v: unknown): StoredRole[] {
  if (!Array.isArray(v) || v.some(r => !ASSIGNABLE.includes(r as StoredRole))) throw bad(`roles must be a list of: ${ASSIGNABLE.join(', ')}.`);
  return [...new Set(v as StoredRole[])];
}

/** Active admins after an operation: DB admin rows plus the ADMIN_EMAILS bootstrap admins (who can never be locked out). */
async function adminsExcluding(tx: Q, userId: string): Promise<number> {
  const rows = await tx.select({ id: users.id, email: users.email }).from(users)
    .innerJoin(userRoles, and(eq(userRoles.userId, users.id), eq(userRoles.roleId, ROLE_ID.admin)))
    .where(and(eq(users.active, true), isNull(users.deletedAt)));
  const emails = new Set(rows.filter(r => r.id !== userId).map(r => normEmail(r.email)));
  for (const e of (process.env.ADMIN_EMAILS ?? '').split(',').map(normEmail).filter(Boolean)) emails.add(e);
  return emails.size;
}

/**
 * What deactivating or deleting this person would touch, for the confirmation dialog. liveProducts and liveWorkshops are the APPROVED ones,
 * exactly what deleteUser archives; bookingsOnLiveWorkshops are the bookings other people hold on those workshops.
 * protectedReason says why the action would be refused: yourself, then a bootstrap admin, then the last active admin.
 */
export async function getUserImpact(id: string, actorEmail: string): Promise<UserImpact> {
  const db = getDb();
  const u = await loadUser(db, id);
  const count = (from: ReturnType<typeof sql>) => sql<number>`(select count(*) ${from})`.mapWith(Number);
  const [n] = await db.select({
    liveProducts: count(sql`from products p where p.seller_id = ${id} and p.status = 'APPROVED'`),
    draftProducts: count(sql`from products p where p.seller_id = ${id} and p.status = 'DRAFT'`),
    liveWorkshops: count(sql`from workshops w where w.host_id = ${id} and w.status = 'APPROVED'`),
    bookingsOnLiveWorkshops: count(sql`from bookings b join workshops w on w.id = b.workshop_id where w.host_id = ${id} and w.status = 'APPROVED' and b.user_id <> ${id}`),
    ordersPlaced: count(sql`from orders o where o.user_id = ${id}`),
    bookingsMade: count(sql`from bookings b where b.user_id = ${id}`),
  }).from(users).where(eq(users.id, id));
  const me = normEmail(actorEmail);
  const protectedReason: UserImpact['protectedReason'] =
    normEmail(u.email) === me ? 'yourself'
    : roleFor(u.email) === 'admin' ? 'bootstrap admin'
    : u.roles.includes('admin') && (await adminsExcluding(db, id)) === 0 ? 'last active admin'
    : undefined;
  return { email: u.email, roles: u.roles, ...n, ...(protectedReason ? { protectedReason } : {}) };
}

type ArchiveReason = 'deactivated' | 'deleted' | 'email_changed';
/** Backs the account up in user_archive before an admin changes it: the user row, roles, seller profile, and the ids and statuses of their products and workshops. */
async function archiveUser(tx: Tx, id: string, reason: ArchiveReason, archivedBy: string, extra: Record<string, unknown> = {}): Promise<void> {
  const [user] = await tx.select().from(users).where(eq(users.id, id));
  if (!user) throw new ApiError(404, 'User not found.');
  const roles = await tx.select().from(userRoles).where(eq(userRoles.userId, id));
  const [sellerProfile] = await tx.select().from(sellerProfiles).where(eq(sellerProfiles.userId, id));
  const owned = await tx.select({ id: products.id, status: products.status }).from(products).where(eq(products.sellerId, id));
  const hosted = await tx.select({ id: workshops.id, status: workshops.status }).from(workshops).where(eq(workshops.hostId, id));
  await tx.insert(userArchive).values({
    userId: id, email: user.email, googleSub: user.googleSub, reason, archivedBy,
    snapshot: { user, roles, sellerProfile: sellerProfile ?? null, products: owned, workshops: hosted, ...extra },
  });
}

async function setRoles(tx: Tx, userId: string, userName: string, roles: StoredRole[], assignedBy: string) {
  const want = roles.map(r => ROLE_ID[r]);
  await tx.delete(userRoles).where(and(eq(userRoles.userId, userId), want.length ? sql`${userRoles.roleId} not in (${sql.join(want.map(w => sql`${w}`), sql`, `)})` : undefined));
  for (const r of roles) await tx.insert(userRoles).values({ userId, roleId: ROLE_ID[r], assignedBy }).onConflictDoNothing();
  if (roles.includes('seller')) await ensureSellerProfile(tx, userId, userName);
}

export async function createUser(input: unknown, actorEmail: string): Promise<AdminUser> {
  const raw = pick(obj(input), ['email', 'name', 'roles']);
  const email = typeof raw.email === 'string' ? raw.email.trim() : '';
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) throw bad('email must be a valid email address.');
  const name = optionalText(raw.name, 'name', 100);
  const roles = raw.roles === undefined ? [] : parseRoles(raw.roles);
  return getDb().transaction(async tx => {
    const [exists] = await tx.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${normEmail(email)}`);
    if (exists) throw new ApiError(409, 'User already exists.');
    const me = await ensureUser(tx, actorEmail);
    const u = await ensureUser(tx, email, name);
    await setRoles(tx, u.id, u.name, roles, me.id);
    return loadUser(tx, u.id);
  });
}

export async function updateUser(id: string, input: unknown, actorEmail: string): Promise<AdminUser> {
  const raw = pick(obj(input), ['roles', 'active', 'name', 'analyticsAccess']);
  if (raw.active !== undefined && typeof raw.active !== 'boolean') throw bad('active must be true or false.');
  if (raw.analyticsAccess !== undefined && typeof raw.analyticsAccess !== 'boolean') throw bad('analyticsAccess must be true or false.');
  const roles = raw.roles === undefined ? undefined : parseRoles(raw.roles);
  const name = raw.name === undefined ? undefined : text(raw.name, 'name', 100);
  const result = await getDb().transaction(async tx => {
    await lockAdmins(tx);
    const me = await ensureUser(tx, actorEmail);
    const [u] = await tx.select().from(users).where(and(eq(users.id, id), isNull(users.deletedAt))).for('update');
    if (!u) throw new ApiError(404, 'User not found.');
    const wasAdmin = (await tx.select().from(userRoles).where(and(eq(userRoles.userId, id), eq(userRoles.roleId, ROLE_ID.admin)))).length > 0;
    const willBeAdmin = roles ? roles.includes('admin') : wasAdmin;
    const willBeActive = raw.active === undefined ? u.active : raw.active;
    if (roleFor(u.email) === 'admin' && (!willBeActive || !willBeAdmin))
      throw new ApiError(409, 'Bootstrap admins (ADMIN_EMAILS) cannot be deactivated or lose admin access.');
    if (id === me.id && (!willBeActive || (wasAdmin && !willBeAdmin))) throw new ApiError(409, 'You cannot remove your own admin access or deactivate yourself.');
    if (wasAdmin && (!willBeAdmin || !willBeActive) && (await adminsExcluding(tx, id)) === 0) throw LAST_ADMIN();
    const willBeSeller = roles ? roles.includes('seller') : (await tx.select().from(userRoles).where(and(eq(userRoles.userId, id), eq(userRoles.roleId, ROLE_ID.seller)))).length > 0;
    if (raw.analyticsAccess !== undefined && !willBeSeller) throw bad('Only sellers can have analytics access.');
    if (raw.active === false && u.active) await archiveUser(tx, id, 'deactivated', me.id);
    const patch: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
    if (raw.active !== undefined) patch.active = raw.active as boolean;
    if (name !== undefined) patch.name = name;
    await tx.update(users).set(patch).where(eq(users.id, id));
    if (roles) await setRoles(tx, id, name ?? u.name, roles, me.id);
    if (raw.analyticsAccess !== undefined) {
      await ensureSellerProfile(tx, id, name ?? u.name); // a seller whose profile row was never created still gets the flag stored
      await setAnalyticsEnabled(id, raw.analyticsAccess as boolean, tx);
    }
    return loadUser(tx, id);
  });
  invalidateWorkshops();
  return result;
}

/**
 * A soft delete: the account is backed up in user_archive, then kept as a row with deleted_at set, signed out (active false, no Google id)
 * and its email swapped for a placeholder, so the real address is free again. Their live products and workshops are hidden (ARCHIVED);
 * drafts, orders and bookings stay as they are.
 */
export async function deleteUser(id: string, actorEmail: string): Promise<void> {
  await getDb().transaction(async tx => {
    await lockAdmins(tx);
    const me = await ensureUser(tx, actorEmail);
    if (id === me.id) throw new ApiError(409, 'You cannot delete yourself.');
    const u = await loadUser(tx, id);
    if (roleFor(u.email) === 'admin') throw new ApiError(409, 'Bootstrap admins (ADMIN_EMAILS) cannot be deleted.');
    if (u.roles.includes('admin') && (await adminsExcluding(tx, id)) === 0) throw LAST_ADMIN();
    await archiveUser(tx, id, 'deleted', me.id);
    await tx.update(users).set({ deletedAt: new Date(), active: false, googleSub: null, email: tombstoneEmail(id), updatedAt: new Date() }).where(eq(users.id, id));
    await tx.update(products).set({ status: 'ARCHIVED', updatedAt: new Date() }).where(and(eq(products.sellerId, id), eq(products.status, 'APPROVED')));
    await tx.update(workshops).set({ status: 'ARCHIVED', updatedAt: new Date() }).where(and(eq(workshops.hostId, id), eq(workshops.status, 'APPROVED')));
  });
  invalidateWorkshops(); // the host's listings are archived
}

/**
 * Moves an account to a new login email. The same row keeps its roles, products and seller profile; the old email goes into user_archive,
 * the Google id is cleared so the person signs in again with the new Google account, and a public email that was the old login email follows.
 */
export async function changeUserEmail(id: string, input: unknown, actorEmail: string): Promise<AdminUser> {
  const raw = pick(obj(input), ['email']);
  const email = typeof raw.email === 'string' ? raw.email.trim() : '';
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) throw bad('Enter a valid email address.');
  const newEmail = normEmail(email);
  return getDb().transaction(async tx => {
    await lockAdmins(tx);
    const me = await ensureUser(tx, actorEmail);
    const [u] = await tx.select().from(users).where(and(eq(users.id, id), isNull(users.deletedAt))).for('update');
    if (!u) throw new ApiError(404, 'User not found.');
    if (id === me.id) throw new ApiError(409, 'You cannot change your own email.');
    if (roleFor(u.email) === 'admin') throw new ApiError(409, 'This account is a bootstrap admin (ADMIN_EMAILS). Change ADMIN_EMAILS first.');
    const previousEmail = u.email;
    if (normEmail(previousEmail) === newEmail) throw bad('The new email is the same as the current one.');
    if (roleFor(newEmail) === 'admin') throw new ApiError(409, 'That email is a bootstrap admin address (ADMIN_EMAILS).');
    const [taken] = await tx.select({ id: users.id }).from(users).where(and(sql`lower(trim(${users.email})) = ${newEmail}`, sql`${users.id} <> ${id}`));
    if (taken) throw new ApiError(409, 'That email already belongs to another account.');
    await archiveUser(tx, id, 'email_changed', me.id, { previousEmail, newEmail });
    await tx.update(users).set({ email: newEmail, googleSub: null, updatedAt: new Date() }).where(eq(users.id, id));
    await tx.update(sellerProfiles).set({ publicEmail: newEmail }).where(and(eq(sellerProfiles.userId, id), sql`lower(trim(${sellerProfiles.publicEmail})) = ${normEmail(previousEmail)}`));
    return loadUser(tx, id);
  });
}

// ---------- seller profiles ----------
type ProfileRow = typeof sellerProfiles.$inferSelect & { cityName?: string | null };
const toProfile = (r: ProfileRow): SellerProfile => ({
  userId: r.userId, displayName: r.displayName,
  ...(r.publicPhone ? { publicPhone: r.publicPhone } : {}), ...(r.publicEmail ? { publicEmail: r.publicEmail } : {}),
  ...(r.privateEmail ? { privateEmail: r.privateEmail } : {}),
  ...(r.instagram ? { instagram: r.instagram } : {}), ...(r.youtube ? { youtube: r.youtube } : {}),
  ...(r.bio ? { bio: r.bio } : {}), ...(r.cityName ? { city: r.cityName, cityId: r.cityId! } : {}),
  ...(r.website ? { website: r.website } : {}), ...(r.category ? { category: r.category } : {}),
  ...(r.logoUrl ? { logoUrl: r.logoUrl } : {}), ...(r.whatsapp ? { whatsapp: r.whatsapp } : {}),
  ...(r.contactMethods?.length ? { contactMethods: r.contactMethods as ContactMethod[] } : {}),
  ...(r.onboardedAt ? { onboardedAt: r.onboardedAt.toISOString() } : {}),
});

async function loadProfile(q: Q, userId: string): Promise<ProfileRow | undefined> {
  const [r] = await q.select({ pf: sellerProfiles, cityName: cities.name }).from(sellerProfiles)
    .leftJoin(cities, eq(cities.id, sellerProfiles.cityId)).where(eq(sellerProfiles.userId, userId));
  return r && { ...r.pf, cityName: r.cityName };
}

export async function getProfileByEmail(email: string): Promise<SellerProfile> {
  const u = await ensureUser(getDb(), email);
  const p = await loadProfile(getDb(), u.id);
  return p ? toProfile(p) : { userId: u.id, displayName: u.name };
}

/** The person's seller_profiles row, or undefined when they have none (unlike getProfileByEmail, which falls back to their account name). */
export async function findProfileByEmail(email: string): Promise<SellerProfile | undefined> {
  const u = await ensureUser(getDb(), email);
  const p = await loadProfile(getDb(), u.id);
  return p ? toProfile(p) : undefined;
}

export async function getProfileById(userId: string): Promise<SellerProfile> {
  const [u] = await getDb().select().from(users).where(and(eq(users.id, userId), isNull(users.deletedAt)));
  if (!u) throw new ApiError(404, 'User not found.');
  const p = await loadProfile(getDb(), userId);
  return p ? toProfile(p) : { userId, displayName: u.name };
}

export async function saveProfile(userId: string, input: unknown): Promise<SellerProfile> {
  const raw = obj(input);
  const v = {
    displayName: text(raw.displayName, 'displayName', 100),
    publicPhone: optionalPhone(raw.publicPhone, 'publicPhone') ?? null,
    publicEmail: optionalEmail(raw.publicEmail, 'publicEmail') ?? null,
    instagram: optionalText(raw.instagram, 'instagram', 200) ?? null,
    youtube: optionalText(raw.youtube, 'youtube', 200) ?? null,
    bio: optionalText(raw.bio, 'bio', 500) ?? null,
  };
  if ('city' in raw) throw bad('city is not accepted; send cityId or cityRef.');
  // The onboarding fields are optional here: a key that is absent keeps the stored value, an empty one clears it.
  const fieldFail = (field: string, message: string) => new ApiError(400, message, field);
  const take = <T,>(field: string, res: FieldResult<T>): T => { if (!res.ok) throw fieldFail(field, res.error); return res.value; };
  const has = (k: string) => k in raw && raw[k] !== undefined && raw[k] !== null;
  const blank = (k: string) => typeof raw[k] === 'string' && !(raw[k] as string).trim();
  const website = has('website') ? take('website', validateWebsite(raw.website)) ?? null : undefined;
  const whatsapp = has('whatsapp') ? take('whatsapp', validateWhatsapp(raw.whatsapp)) ?? null : undefined;
  const logoUrl = has('logoUrl') ? (blank('logoUrl') ? null : take('logoUrl', validateLogoUrl(raw.logoUrl))) : undefined;
  if (logoUrl && !isHttpUrl(logoUrl)) throw fieldFail('logoUrl', 'Upload your logo.');
  const category = has('category') ? (blank('category') ? null : take('category', validateCategory(raw.category))) : undefined;
  if (has('contactMethods') && !Array.isArray(raw.contactMethods)) throw fieldFail('contactMethods', 'Choose at least one way for customers to reach you.');
  const methodsIn = has('contactMethods') ? (raw.contactMethods as unknown[]) : undefined;
  const result = await getDb().transaction(async tx => {
    const [u] = await tx.select({ id: users.id, email: users.email }).from(users).where(and(eq(users.id, userId), isNull(users.deletedAt)));
    if (!u) throw new ApiError(404, 'User not found.');
    const holds = await tx.select({ r: userRoles.roleId }).from(userRoles).where(and(eq(userRoles.userId, userId), inArray(userRoles.roleId, [ROLE_ID.seller, ROLE_ID.admin])));
    if (!holds.length && !(await isEnvAdmin(tx, userId))) throw bad('That user is not a seller.');
    const [cur] = await tx.select().from(sellerProfiles).where(eq(sellerProfiles.userId, userId));
    // A seller does not type their public email here: it starts as the one they registered with and changes only through the emailed-code flow
    // (lib/profile-emails). An admin's profile form still sets it directly.
    const vals = holds.some(h => h.r === ROLE_ID.seller) ? { ...v, publicEmail: cur?.publicEmail ?? u.email } : v;
    // Neither cityId nor cityRef clears the profile city.
    const cityId = await resolveCityInput(tx, raw);
    const extra: Partial<typeof sellerProfiles.$inferInsert> = {};
    if (website !== undefined) extra.website = website;
    if (whatsapp !== undefined) extra.whatsapp = whatsapp;
    if (logoUrl !== undefined) {
      // With uploads configured, a new logo must sit in this account's own logos/ folder; the stored one may be saved again.
      const cfg = storageConfig();
      // No uploads configured in production: a new arbitrary link would be rendered as an image for admins.
      if (logoUrl && logoUrl !== cur?.logoUrl && !cfg && process.env.NODE_ENV === 'production') throw fieldFail('logoUrl', 'Upload your logo.');
      if (logoUrl && logoUrl !== cur?.logoUrl && cfg && !isOwnLogoUrl(cfg, userId, logoUrl)) throw fieldFail('logoUrl', 'Upload your logo.');
      extra.logoUrl = logoUrl;
    }
    if (category !== undefined) {
      if (category && category !== cur?.category) {
        try { extra.category = await canonicalCategory(tx, category); }
        catch (e) { throw e instanceof ApiError ? fieldFail('category', e.message) : e; }
      } else extra.category = category;
    }
    if (methodsIn !== undefined) {
      if (methodsIn.length === 0) extra.contactMethods = [];
      else {
        const eff = {
          mobile: v.publicPhone ?? undefined,
          whatsapp: whatsapp !== undefined ? whatsapp : cur?.whatsapp,
          instagram: v.instagram, website: website !== undefined ? website : cur?.website,
        };
        const cm = validateContactMethods(methodsIn.filter(m => CONTACT_METHOD_VALUES.includes(m as ContactMethod)), eff);
        if (!cm.ok) {
          const [k, msg] = Object.entries(cm.errors)[0];
          throw fieldFail(k === 'mobile' ? 'publicPhone' : k, k === 'mobile' ? 'Add a public phone to list Phone.' : msg!);
        }
        extra.contactMethods = cm.value;
      }
    }
    await tx.insert(sellerProfiles).values({ userId, ...vals, cityId, ...extra })
      .onConflictDoUpdate({ target: sellerProfiles.userId, set: { ...vals, cityId, ...extra } });
    return toProfile((await loadProfile(tx, userId))!);
  });
  invalidateWorkshops();
  return result;
}
/** Adds a logo to a profile that has none. Everything else about an onboarded seller's profile stays locked. */
export async function addMissingLogo(userId: string, input: unknown): Promise<SellerProfile> {
  const raw = obj(input);
  const res = validateLogoUrl(raw.logoUrl);
  if (!res.ok || !res.value || !isHttpUrl(res.value)) throw new ApiError(400, 'Upload your logo.', 'logoUrl');
  const logoUrl = res.value;
  const cfg = storageConfig();
  if (!cfg && process.env.NODE_ENV === 'production') throw new ApiError(400, 'Upload your logo.', 'logoUrl');
  if (cfg && !isOwnLogoUrl(cfg, userId, logoUrl)) throw new ApiError(400, 'Upload your logo.', 'logoUrl');
  const result = await getDb().transaction(async tx => {
    const [cur] = await tx.select().from(sellerProfiles).where(eq(sellerProfiles.userId, userId));
    if (!cur) throw new ApiError(404, 'Profile not found.');
    if (cur.logoUrl) throw new ApiError(403, 'Your details are locked. Contact Craftofy to change them.');
    await tx.update(sellerProfiles).set({ logoUrl }).where(eq(sellerProfiles.userId, userId));
    return toProfile((await loadProfile(tx, userId))!);
  });
  invalidateWorkshops();
  return result;
}
async function isEnvAdmin(tx: Tx, userId: string) {
  const [u] = await tx.select({ email: users.email }).from(users).where(eq(users.id, userId));
  return !!u && roleFor(u.email) === 'admin';
}
