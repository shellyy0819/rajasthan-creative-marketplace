import { and, count, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { getDb } from '../db/client';
import { allocateId } from '../db/ids';
import { istParts, productsQuery, toAdminProduct, toProductRow, toWorkshop, toAdminWorkshop, toWorkshopRow, withPrices, workshopsQuery, type ProductInput, type WorkshopInput } from '../db/mappers';
import { ROLE_ID, ensureUser } from '../db/people';
import { products as productsT, userRoles, users, workshopPrices as workshopPricesT, workshopRequests as workshopRequestsT, workshopTopics, workshops as workshopsT } from '../db/schema';
import type { Tx } from '../db/client';
import { cityForRequestText, resolveCityInput } from './cities';
import { canonicalCategory } from './categories';
import { resolveSourcingTypeId } from './sourcing-types';
import type { Actor } from './authz';
import { ApiError } from './errors';
import { bad, int, obj, oneOf, optionalEmail, optionalImageUrl, optionalInt, optionalPhone, optionalText, optionalUuid, pick, text, validDate, type Raw } from './validate';
import { parseDiscount } from './workshop-discount';
import { CLASS_CONTACT_MESSAGE, isCurrent, parseListingFields, priceCache, type PriceRow } from './workshop-listing';
import { markRequestListed } from './workshop-requests';
import { loadImages, parseImages, resolveImages, saveImages, unreferencedKeys } from './product-images';
import { deleteObjects, storageConfig } from './storage';
import type { AdminProduct, Workshop } from './types';
import { invalidateWorkshops } from './workshop-cache';

const PRODUCT_KEYS = ['name', 'category', 'sourcingTypeId', 'cityId', 'cityRef', 'pricePaise', 'description', 'stock', 'status', 'images', 'workshopId', 'pickupLocation'] as const;
const WORKSHOP_KEYS = [
  'title', 'type', 'pricePaise', 'cityId', 'cityRef', 'venue', 'date', 'time', 'seats', 'host', 'hostId', 'description', 'status',
  'kind', 'mode', 'topicId', 'platform', 'schedule', 'endsOn', 'languages', 'level', 'experience', 'certifications', 'freeTrial', 'freeTrialDays', 'makes', 'included', 'bring', 'minAge',
  'whatsapp', 'instagram', 'website', 'images', 'prices', 'joinLink', 'contactName', 'contactPhone', 'phonePublic', 'contactEmail', 'sourceRequestId', 'useRequestCity', 'discountPricePaise', 'discountUntil', 'discountCondition',
] as const;
const MAX_WORKSHOP_IMAGES = 3;
const PRODUCT_STATUSES = ['APPROVED', 'DRAFT', 'ARCHIVED'] as const;
const WORKSHOP_STATUSES = ['APPROVED', 'DRAFT', 'ARCHIVED'] as const;
const PUBLISH_DENIED = () => new ApiError(403, 'Only an admin can publish a product.');

function optionalWorkshopId(v: unknown): string | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string' || !/^w\d+$/.test(v)) throw bad('workshopId must look like w1.');
  return v;
}

/** A free-text `city` is never accepted: cities come from a signed place-search ref or an existing id. */
function rejectFreeTextCity(input: Raw) {
  if ('city' in input) throw bad('city is not accepted; send cityId or cityRef.');
}

type ProductFields = Omit<ProductInput, 'cityId'>;
function validateProduct(v: Raw): ProductFields {
  return {
    name: text(v.name, 'name', 200),
    category: typeof v.category === 'string' ? v.category : '', // checked against the categories table inside the transaction
    sourcingTypeId: optionalInt(v.sourcingTypeId, 'sourcingTypeId', 0, 1_000_000) ?? 0, // 0 = not chosen; resolved against the sourcing_types table inside the transaction
    pricePaise: optionalInt(v.pricePaise, 'pricePaise', 0, 10_000_000),
    description: text(v.description, 'description', 2000),
    stock: int(v.stock, 'stock', 0, 100_000),
    status: oneOf(v.status ?? 'DRAFT', 'status', PRODUCT_STATUSES), // new posts start as drafts; only an explicit admin choice publishes
    workshopId: optionalWorkshopId(v.workshopId),
    pickupLocation: optionalText(v.pickupLocation, 'pickupLocation', 200),
  };
}

const inputOf = (p: typeof productsT.$inferSelect): ProductInput => ({
  name: p.name, category: p.category, cityId: p.cityId, sourcingTypeId: p.sourcingTypeId, pricePaise: p.pricePaise, description: p.description,
  stock: p.stock, status: p.status, workshopId: p.workshopId ?? undefined,
  pickupLocation: p.pickupLocation ?? undefined,
});
// What a reviewer approves: everything except the status and the stock. How many are left is not reviewed, so changing it never sends a live listing back to review.
const contentOf = (p: ProductInput) => { const { status: _s, stock: _k, ...rest } = toProductRow(p); return JSON.stringify(rest); };

async function requireWorkshop(tx: Tx, id: string | undefined) {
  if (!id) return;
  const [w] = await tx.select({ id: workshopsT.id }).from(workshopsT).where(eq(workshopsT.id, id));
  if (!w) throw bad('workshopId does not match a workshop.');
}

/** The user must exist, be active, and hold the seller or admin role to own products. */
async function requireSellerUser(tx: Tx, id: string) {
  const [u] = await tx.select({ id: users.id, active: users.active }).from(users).where(eq(users.id, id));
  const roleRows = u ? await tx.select({ r: userRoles.roleId }).from(userRoles).where(and(eq(userRoles.userId, id), inArray(userRoles.roleId, [ROLE_ID.seller, ROLE_ID.admin]))) : [];
  if (!u || !u.active || !roleRows.length) throw bad('sellerId must be an active user with the seller role.');
}

async function loadAdminProduct(tx: Tx, id: string): Promise<AdminProduct> {
  const [row] = await productsQuery(tx).where(eq(productsT.id, id));
  return toAdminProduct(row);
}

/** Removes photos from S3 after the database change is committed. Best effort: a failure never fails the request. */
async function dropStoredPhotos(keys: string[]) {
  const cfg = storageConfig();
  if (!cfg || !keys.length) return;
  try { await deleteObjects(cfg, keys); } catch (e) { console.error('could not delete stored photos', (e as Error)?.name ?? 'error'); }
}

export async function createProduct(input: unknown, actor: Actor): Promise<AdminProduct> {
  rejectFreeTextCity(obj(input));
  const raw = pick(obj(input), [...PRODUCT_KEYS, 'sellerId']);
  const assigned = optionalUuid(raw.sellerId, 'sellerId');
  delete raw.sellerId;
  const seller = actor.role === 'seller';
  const data = validateProduct(raw);
  const imageUrls = parseImages(raw.images) ?? [];
  if (seller && data.status === 'APPROVED') throw PUBLISH_DENIED();
  return getDb().transaction(async tx => {
    const me = await ensureUser(tx, actor.email);
    let sellerId = me.id;
    if (seller) {
      if (assigned && assigned !== me.id) throw new ApiError(403, 'Only an admin can assign a seller.');
    } else if (assigned) {
      await requireSellerUser(tx, assigned);
      sellerId = assigned;
    }
    data.category = await canonicalCategory(tx, data.category);
    data.sourcingTypeId = await resolveSourcingTypeId(tx, data.sourcingTypeId);
    const cityId = (await resolveCityInput(tx, raw, { required: true }))!;
    await requireWorkshop(tx, data.workshopId);
    const id = await allocateId(tx, 'p');
    const published = data.status === 'APPROVED' ? { publishedBy: me.id, publishedAt: new Date() } : {};
    await tx.insert(productsT).values({ id, sellerId, ...toProductRow({ ...data, cityId }), ...published });
    await saveImages(tx, id, await resolveImages(tx, { urls: imageUrls, userId: me.id, isAdmin: !seller, cfg: storageConfig() }));
    return loadAdminProduct(tx, id);
  });
}

export async function updateProduct(id: string, input: unknown, actor: Actor): Promise<AdminProduct> {
  rejectFreeTextCity(obj(input));
  const raw = pick(obj(input), [...PRODUCT_KEYS, 'sellerId']);
  const assigned = optionalUuid(raw.sellerId, 'sellerId');
  delete raw.sellerId;
  const seller = actor.role === 'seller';
  const imageUrls = parseImages(raw.images);
  const { product, removedKeys } = await getDb().transaction(async tx => {
    const me = await ensureUser(tx, actor.email);
    const [row] = await tx.select().from(productsT).where(eq(productsT.id, id)).for('update');
    // A seller must not learn that someone else's product exists.
    if (!row || (seller && row.sellerId !== me.id)) throw new ApiError(404, 'Product not found.');
    if (seller && assigned && assigned !== me.id) throw new ApiError(403, 'Only an admin can assign a seller.');
    const current = inputOf(row);
    // An edit that sends neither cityId nor cityRef keeps the product's city; a cityRef wins over a cityId.
    const cityId = (await resolveCityInput(tx, { cityId: current.cityId, ...raw }, { required: true }))!;
    let next: ProductInput = { ...validateProduct({ ...current, ...raw }), cityId };
    const currentImages = await loadImages(tx, id);
    const nextImages = imageUrls === undefined ? currentImages : await resolveImages(tx, { urls: imageUrls, productId: id, userId: me.id, isAdmin: !seller, cfg: storageConfig() });
    const photosChanged = JSON.stringify(currentImages.map(r => r.url)) !== JSON.stringify(nextImages.map(r => r.url));
    if (seller) {
      if (row.status !== 'APPROVED' && next.status === 'APPROVED') throw PUBLISH_DENIED();
      // A live listing whose content changed goes back to review.
      if (row.status === 'APPROVED' && next.status === 'APPROVED' && (photosChanged || contentOf(next) !== contentOf(current))) next = { ...next, status: 'DRAFT' };
    }
    let sellerId = row.sellerId;
    if (!seller && assigned && assigned !== row.sellerId) { await requireSellerUser(tx, assigned); sellerId = assigned; }
    next.category = await canonicalCategory(tx, next.category);
    next.sourcingTypeId = await resolveSourcingTypeId(tx, next.sourcingTypeId, row.sourcingTypeId);
    await requireWorkshop(tx, next.workshopId);
    const publishing = next.status === 'APPROVED' && row.status !== 'APPROVED';
    await tx.update(productsT).set({
      ...toProductRow(next), sellerId, updatedAt: new Date(),
      ...(publishing ? { publishedBy: me.id, publishedAt: new Date() } : {}),
    }).where(eq(productsT.id, id));
    const { removedKeys } = await saveImages(tx, id, nextImages);
    return { product: await loadAdminProduct(tx, id), removedKeys };
  });
  await dropStoredPhotos(removedKeys);
  return product;
}

/**
 * Changes only how many are in stock (0 is sold out). A seller can do it on their own products and an admin on any, whatever the status,
 * and it takes effect at once: it never waits for review and never changes the status.
 */
export async function setProductStock(id: string, input: unknown, actor: Actor): Promise<AdminProduct> {
  const stock = int(obj(input).stock, 'stock', 0, 100_000);
  const seller = actor.role === 'seller';
  return getDb().transaction(async tx => {
    const me = await ensureUser(tx, actor.email);
    const [row] = await tx.select().from(productsT).where(eq(productsT.id, id)).for('update');
    if (!row || (seller && row.sellerId !== me.id)) throw new ApiError(404, 'Product not found.');   // a seller must not learn that someone else's product exists
    await tx.update(productsT).set({ stock, updatedAt: new Date() }).where(eq(productsT.id, id));
    return loadAdminProduct(tx, id);
  });
}

export async function deleteProduct(id: string): Promise<void> {
  const keys = await getDb().transaction(async tx => {
    // Lock the product first: an edit in flight finishes (and its photos are visible) before we read the list.
    const [locked] = await tx.select({ id: productsT.id }).from(productsT).where(eq(productsT.id, id)).for('update');
    if (!locked) throw new ApiError(404, 'Product not found.');
    const own = (await loadImages(tx, id)).flatMap(r => (r.key ? [r.key] : []));
    await tx.delete(productsT).where(eq(productsT.id, id));
    return unreferencedKeys(tx, own); // a file another product still shows stays
  });
  await dropStoredPhotos(keys);
}

type WorkshopFields = Omit<WorkshopInput, 'cityId'> & { prices: PriceRow[] };
function validateWorkshop(v: Raw): WorkshopFields {
  const l = parseListingFields(v);
  const online = l.mode === 'online';
  // The price rows decide FREE/PAID and the "from" price. Without rows the old single type + price applies (an online class with neither is free).
  let cache: { type: 'FREE' | 'PAID'; pricePaise: number };
  if (l.prices.length) cache = priceCache(l.prices);
  else if (online && v.type === undefined) cache = { type: 'FREE', pricePaise: 0 };
  else {
    const type = oneOf(v.type, 'type', ['FREE', 'PAID'] as const);
    cache = { type, pricePaise: type === 'FREE' ? 0 : int(v.pricePaise, 'pricePaise', 1, 10_000_000) };
  }
  const time = v.time ?? l.schedule?.time;
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw bad('time must be HH:MM (24-hour).');
  const images = v.images === undefined || v.images === null ? [] : Array.isArray(v.images) && v.images.length <= MAX_WORKSHOP_IMAGES ? v.images.map(u => optionalImageUrl(u) ?? '').filter(Boolean) : (() => { throw bad(`images must be a list of up to ${MAX_WORKSHOP_IMAGES} https URLs.`); })();
  const status = oneOf(v.status ?? 'DRAFT', 'status', WORKSHOP_STATUSES);
  // A class is contact-only: a published one needs at least one public way to reach the host.
  const phone = v.contactPhone === undefined ? undefined : optionalPhone(v.contactPhone, 'contactPhone');
  const phonePublic = v.phonePublic === true || v.phonePublic === 'true';
  if (phonePublic && !phone) throw bad('contactPhone is needed to show the phone number to the audience.');
  // (a phone number shown to the audience counts as a public contact)
  if (status === 'APPROVED' && (l.kind === 'class' || online) && !l.whatsapp && !l.instagram && !phonePublic && !(l.website && /^https?:\/\//i.test(l.website))) throw bad(CLASS_CONTACT_MESSAGE);
  const discount = parseDiscount(v.discountPricePaise, v.discountUntil, cache.type === 'PAID' ? cache.pricePaise : null, { requireFuture: false, condition: v.discountCondition });
  const date = validDate(v.date);
  if (l.endsOn && l.endsOn < date) throw bad('endsOn cannot be before the start date.');
  return {
    title: text(v.title, 'title', 200),
    ...cache, ...discount,
    kind: l.kind, mode: l.mode, topicId: l.topicId,
    venue: online ? optionalText(v.venue, 'venue', 200) ?? null : text(v.venue, 'venue', 200),
    date, time, endsOn: l.endsOn,
    seats: online ? optionalInt(v.seats, 'seats', 1, 1000) : int(v.seats, 'seats', 1, 1000),
    host: text(v.host, 'host', 200),
    description: text(v.description, 'description', 2000),
    status,
    platform: l.platform, schedule: l.schedule, languages: l.languages, level: l.level, experience: l.experience, certifications: l.certifications,
    freeTrial: l.freeTrial, freeTrialDays: l.freeTrialDays, makes: l.makes, included: l.included, bring: l.bring, minAge: l.minAge, whatsapp: l.whatsapp,
    ...(v.joinLink === undefined ? {} : { joinLink: l.joinLink }), instagram: l.instagram, website: l.website, images, prices: l.prices,
    ...(v.contactName === undefined ? {} : { contactName: optionalText(v.contactName, 'contactName', 100) ?? null }),
    phonePublic,
    ...(phone === undefined && v.contactPhone === undefined ? {} : { contactPhone: phone ? `+91${phone.slice(-10)}` : null }),
    ...(v.contactEmail === undefined ? {} : { contactEmail: optionalEmail(v.contactEmail, 'contactEmail') ?? null }),
  };
}

const ALREADY_PUBLISHED = 'A published listing that has not ended already came from this request. Set it to Draft first, or keep this one as a Draft.';
/**
 * Drafts of one request may be duplicated, and so may a listing that has ended (a new run). But two listings of one request cannot be live
 * (published and not ended) at the same time. The request row is locked first so two admins cannot both pass the check.
 */
async function assertNoOtherPublished(tx: Tx, sourceRequestId: string | null | undefined, exceptId?: string) {
  if (!sourceRequestId) return;
  await tx.select({ id: workshopRequestsT.id }).from(workshopRequestsT).where(eq(workshopRequestsT.id, sourceRequestId)).for('update');
  const others = await tx.select({ startsAt: workshopsT.startsAt, endsOn: workshopsT.endsOn, kind: workshopsT.kind }).from(workshopsT)
    .where(and(eq(workshopsT.sourceRequestId, sourceRequestId), eq(workshopsT.status, 'APPROVED'), exceptId ? ne(workshopsT.id, exceptId) : undefined));
  if (others.some(o => isCurrent({ date: istParts(o.startsAt).date, endsOn: o.endsOn, kind: o.kind }))) throw new ApiError(409, ALREADY_PUBLISHED);
}

async function requireTopic(tx: Tx, id: number | null) {
  if (id === null) return;
  const [t] = await tx.select({ id: workshopTopics.id }).from(workshopTopics).where(eq(workshopTopics.id, id));
  if (!t) throw bad('topicId does not match a topic.');
}

async function savePrices(tx: Tx, workshopId: string, rows: PriceRow[]) {
  await tx.delete(workshopPricesT).where(eq(workshopPricesT.workshopId, workshopId));
  if (rows.length) await tx.insert(workshopPricesT).values(rows.map((r, position) => ({ workshopId, label: r.label, amountPaise: r.amountPaise, sessions: r.sessions, position })));
}

async function requireHost(tx: Tx, id: string | undefined) {
  if (!id) return;
  const [u] = await tx.select({ id: users.id }).from(users).where(eq(users.id, id));
  if (!u) throw bad('hostId does not match a user.');
}

async function loadWorkshop(tx: Tx, id: string): Promise<Workshop> {
  const [row] = await workshopsQuery(tx).where(eq(workshopsT.id, id));
  return (await withPrices(tx, [toAdminWorkshop(row)]))[0];
}

/** `adminEmail` (the signed-in admin) is recorded as the creator. A new listing is a Draft unless the input says otherwise. */
export async function createWorkshop(input: unknown, adminEmail?: string): Promise<Workshop> {
  rejectFreeTextCity(obj(input));
  const raw: Raw = pick(obj(input), WORKSHOP_KEYS);
  const hostId = optionalUuid(raw.hostId, 'hostId');
  const sourceRequestId = optionalUuid(raw.sourceRequestId, 'sourceRequestId');
  const data = validateWorkshop(raw);
  const result = await getDb().transaction(async tx => {
    await requireHost(tx, hostId);
    await requireTopic(tx, data.topicId);
    if (data.status === 'APPROVED') await assertNoOtherPublished(tx, sourceRequestId);
    let cityId = await resolveCityInput(tx, raw, { required: data.mode !== 'online' && !(raw.useRequestCity === true && sourceRequestId) });
    // Publishing a host's request whose typed city matched no known city: use the city the host wrote in the request (read here, never sent by the browser).
    if (cityId == null && data.mode !== 'online' && raw.useRequestCity === true && sourceRequestId) {
      const [req] = await tx.select({ city: workshopRequestsT.city }).from(workshopRequestsT).where(eq(workshopRequestsT.id, sourceRequestId));
      if (!req?.city?.trim()) throw bad('city is required.');
      cityId = await cityForRequestText(tx, req.city);
    }
    const id = await allocateId(tx, 'w');
    const [creator] = adminEmail ? await tx.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${adminEmail.toLowerCase()}`) : [];
    await tx.insert(workshopsT).values({ id, ...toWorkshopRow({ ...data, cityId }), hostId: hostId ?? null, booked: 0, createdBy: creator?.id ?? null, sourceRequestId: sourceRequestId ?? null });
    await savePrices(tx, id, data.prices);
    if (sourceRequestId) await markRequestListed(tx, sourceRequestId, id);
    return loadWorkshop(tx, id);
  });
  invalidateWorkshops(); // after the commit, so nobody re-caches the old data
  return result;
}

/** `owns` and `keepStatus` are for a seller editing their own listing: the check and the kept status use the locked row, so nothing can change in between. */
export async function updateWorkshop(id: string, input: unknown, opts: { owns?: (w: Workshop) => boolean; keepStatus?: boolean } = {}): Promise<Workshop> {
  rejectFreeTextCity(obj(input));
  const patch = pick(obj(input), WORKSHOP_KEYS);
  const hostId = optionalUuid(patch.hostId, 'hostId');
  const result = await getDb().transaction(async tx => {
    const [joined] = await workshopsQuery(tx).where(eq(workshopsT.id, id)).for('update', { of: workshopsT });
    if (!joined) throw new ApiError(404, 'Workshop not found.');
    const row = joined.w;
    // The admin view: it carries the private phone and the choice to show it, so an edit that leaves them alone keeps them.
    const [current] = await withPrices(tx, [toAdminWorkshop(joined)]);
    if (opts.owns && !opts.owns(current)) throw new ApiError(404, 'Workshop not found.');
    const merged: Raw = { ...current, ...patch, ...(opts.keepStatus ? { status: current.status } : {}) };
    // Clearing every price plan without naming a type means "no plans": the old cached type and price must not survive.
    if (Array.isArray(patch.prices) && patch.prices.length === 0 && !('type' in patch)) { delete merged.type; delete merged.pricePaise; }
    const next = validateWorkshop(merged);
    await requireTopic(tx, next.topicId);
    const cityId = await resolveCityInput(tx, { cityId: row.cityId ?? undefined, ...patch }, { required: next.mode !== 'online' });
    if (next.status === 'APPROVED') await assertNoOtherPublished(tx, row.sourceRequestId, id);
    if (next.seats !== null && next.seats < row.booked) throw bad(`seats cannot be less than the ${row.booked} already booked.`);
    if (hostId) await requireHost(tx, hostId);
    await tx.update(workshopsT).set({
      ...toWorkshopRow({ ...next, cityId }), updatedAt: new Date(), ...(hostId ? { hostId } : patch.hostId === null || patch.hostId === '' ? { hostId: null } : {}),
    }).where(eq(workshopsT.id, id));
    if ('prices' in patch) await savePrices(tx, id, next.prices);
    return loadWorkshop(tx, id);
  });
  invalidateWorkshops(); // after the commit, so nobody re-caches the old data
  return result;
}

/** Deleting a workshop keeps its products (they just lose the link). Returns how many were unlinked. */
export async function deleteWorkshop(id: string): Promise<{ unlinkedProducts: number }> {
  const result = await getDb().transaction(async tx => {
    const [{ n }] = await tx.select({ n: count() }).from(productsT).where(eq(productsT.workshopId, id));
    const [gone] = await tx.select({ source: workshopsT.sourceRequestId }).from(workshopsT).where(eq(workshopsT.id, id));
    // A request that became this listing is open again, so an admin can list it anew (before the delete: the foreign key would clear the link first)...
    await tx.update(workshopRequestsT).set({ status: 'received', listedWorkshopId: null }).where(and(eq(workshopRequestsT.listedWorkshopId, id), eq(workshopRequestsT.status, 'listed')));
    const rows = await tx.delete(workshopsT).where(eq(workshopsT.id, id)).returning({ id: workshopsT.id });
    if (!rows.length) throw new ApiError(404, 'Workshop not found.');
    // ...unless another listing of the same request is left: then the request points at the newest of those.
    if (gone?.source) {
      const [newest] = await tx.select({ id: workshopsT.id }).from(workshopsT).where(eq(workshopsT.sourceRequestId, gone.source)).orderBy(sql`length(${workshopsT.id}) desc`, desc(workshopsT.id)).limit(1);
      if (newest) await tx.update(workshopRequestsT).set({ status: 'listed', listedWorkshopId: newest.id }).where(eq(workshopRequestsT.id, gone.source));
    }
    return { unlinkedProducts: n };
  });
  invalidateWorkshops(); // after the commit, so nobody re-caches the old data
  return result;
}
