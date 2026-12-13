import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import { getDb } from '../db/client';
import type { Q } from '../db/client';
import { workshopRequests, workshopTopics, workshops } from '../db/schema';
import { verifyCityRef } from './city-ref';
import { ApiError } from './errors';
import { CODE_TTL_MS, MAX_CODE_SENDS, MAX_CODE_TRIES, RESEND_AFTER_MS, UNVERIFIED_KEEP_MS, codeMatches, hashCode, isUuid, newCode } from './email-code';
import { mailConfigured, sendMail } from './mailer';
import { normalizePhone } from './phone';
import { contactEmail } from './site';
import { otpSender } from './settings';
import { notifyTeam } from './workshop-notify';
import { isRequestImageUrl, storageConfig } from './storage';
import { EMAIL_RE, bad, int, obj, oneOf, optionalText, text } from './validate';
import { istParts } from '../db/mappers';
import { parseDiscount } from './workshop-discount';
import { CLASS_CONTACT_MESSAGE, isCurrent, type Make, optionalWebsite, parseListingFields, priceCache, type Level, type PriceRow, type Schedule } from './workshop-listing';

import { MAX_REQUEST_IMAGES } from './workshop-requests-shared';
export { MAX_REQUEST_IMAGES };
export const REQUEST_KINDS = ['workshop', 'meetup', 'popup', 'market', 'class'] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];
export const KIND_LABEL: Record<RequestKind, string> = { workshop: 'Workshop', meetup: 'Meetup', popup: 'Pop-up', market: 'Flea market', class: 'Online class' };

export type WorkshopRequest = {
  id: string; hostName: string; contactName: string; phone: string; phonePublic: boolean; email: string; city: string; venue: string; title: string;
  kind: RequestKind; mode: 'in_person' | 'online'; topicId?: number; topic?: string; description: string; startDate: string; endDate: string; startTime?: string; endTime?: string;
  status: 'unverified' | 'received' | 'listed' | 'on_hold' | 'archived'; emailVerified: boolean; images: string[]; seats?: number; priceType: 'FREE' | 'PAID'; pricePaise?: number; discountPricePaise?: number; discountUntil?: string; discountCondition?: string; instagram?: string; website?: string; notes?: string; createdAt: string;
  makes: Make[]; included: string[]; bring: string[]; minAge?: number;
  endsOn?: string; platform?: string; schedule?: Schedule; languages: string[]; level?: Level; experience?: string; certifications?: string; freeTrial: boolean; freeTrialDays?: number; joinLink?: string; whatsapp?: string; prices: PriceRow[]; listedWorkshopId?: string; listedStatus?: string; listedEnded?: boolean;
};

const toRequest = (r: typeof workshopRequests.$inferSelect): WorkshopRequest => ({
  id: r.id, hostName: r.hostName, contactName: r.contactName, phone: r.phone, phonePublic: r.phonePublic, email: r.email, city: r.city ?? '', venue: r.venue ?? '', title: r.title,
  kind: r.kind as RequestKind, mode: r.mode as 'in_person' | 'online', ...(r.topicId != null ? { topicId: r.topicId } : {}), description: r.description, startDate: r.startDate, endDate: r.endDate,
  ...(r.startTime ? { startTime: r.startTime } : {}), ...(r.endTime ? { endTime: r.endTime } : {}),
  ...(r.seats != null ? { seats: r.seats } : {}), priceType: r.priceType as 'FREE' | 'PAID', ...(r.pricePaise != null ? { pricePaise: r.pricePaise } : {}),
  ...(r.discountPricePaise != null ? { discountPricePaise: r.discountPricePaise, ...(r.discountUntil ? { discountUntil: r.discountUntil.toISOString() } : {}), ...(r.discountCondition ? { discountCondition: r.discountCondition } : {}) } : {}),
  ...(r.instagram ? { instagram: r.instagram } : {}), ...(r.website ? { website: r.website } : {}), ...(r.notes ? { notes: r.notes } : {}),
  status: r.status as WorkshopRequest['status'], emailVerified: r.verifiedAt != null, images: r.images ?? [], createdAt: r.createdAt.toISOString(),
  ...(r.endsOn ? { endsOn: r.endsOn } : {}), ...(r.platform ? { platform: r.platform } : {}), ...(r.schedule ? { schedule: r.schedule as Schedule } : {}),
  languages: r.languages ?? [], ...(r.level ? { level: r.level as Level } : {}), ...(r.experience ? { experience: r.experience } : {}), ...(r.certifications ? { certifications: r.certifications } : {}),
  makes: (r.makes ?? []) as Make[], included: r.included ?? [], bring: r.bring ?? [], ...(r.minAge != null ? { minAge: r.minAge } : {}),
  freeTrial: r.freeTrial, ...(r.freeTrialDays != null ? { freeTrialDays: r.freeTrialDays } : {}), ...(r.joinLink ? { joinLink: r.joinLink } : {}), ...(r.whatsapp ? { whatsapp: r.whatsapp } : {}), prices: (r.prices ?? []) as PriceRow[], ...(r.listedWorkshopId ? { listedWorkshopId: r.listedWorkshopId } : {}),
});

/** An admin made a listing from this request: remember which one, and take it out of the to-do state. Throws 400 when the request does not exist. */
export async function markRequestListed(q: Q, requestId: string, workshopId: string): Promise<void> {
  const [row] = await q.select({ status: workshopRequests.status }).from(workshopRequests).where(eq(workshopRequests.id, requestId)).for('update');
  if (!row) throw bad('sourceRequestId does not match a request.');
  await q.update(workshopRequests).set({ status: 'listed', listedWorkshopId: workshopId }).where(eq(workshopRequests.id, requestId));
}

/**
 * Where an admin has put a reviewed request: New (received), On hold or Archived. A request that is still waiting for its email code
 * cannot be moved, and one that already became a listing is managed through that listing.
 */
export async function setRequestStatus(id: string, status: 'received' | 'on_hold' | 'archived'): Promise<WorkshopRequest> {
  const [row] = await getDb().select().from(workshopRequests).where(eq(workshopRequests.id, id));
  if (!row) throw new ApiError(404, 'Request not found.');
  if (row.status === 'unverified') throw new ApiError(409, 'This request has not been confirmed by email yet.');
  if (row.status === 'listed') throw new ApiError(409, 'This request became a listing: change the listing instead.');
  const [updated] = await getDb().update(workshopRequests).set({ status }).where(eq(workshopRequests.id, id)).returning();
  return toRequest(updated);
}

/** The topic's name for display (the row only keeps the id). */
export async function withTopicName(r: WorkshopRequest): Promise<WorkshopRequest> {
  if (r.topicId == null || r.topic) return r;
  const [t] = await getDb().select({ name: workshopTopics.name }).from(workshopTopics).where(eq(workshopTopics.id, r.topicId));
  return t ? { ...r, topic: t.name } : r;
}

function isoDate(v: unknown, field: string): string {
  const s = typeof v === 'string' ? v.trim() : '';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00Z`) : null;
  if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) throw bad(`${field} must be a date like 2026-12-18.`);
  return s;
}
function optionalTime(v: unknown, field: string): string | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v.trim())) throw bad(`${field} must be a time like 18:30.`);
  return v.trim();
}
/** Up to 3 distinct photo urls that were uploaded through the form's own upload area; anything else is refused. */
function requestImages(v: unknown): string[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > MAX_REQUEST_IMAGES) throw bad(`images must be a list of up to ${MAX_REQUEST_IMAGES} photo urls.`);
  const urls = [...new Set(v.map(u => (typeof u === 'string' ? u.trim() : '')))];
  if (!urls.length) return [];
  const cfg = storageConfig();
  if (!cfg || urls.some(u => !isRequestImageUrl(cfg, u))) throw bad('One or more photos are not allowed.');
  return urls;
}

/** The city must be a pick from the city search (signed reference); stored as "Name, State". An online class may leave it out (it is optional and only tracks where the instructor is from). */
function cityLabel(ref: unknown): string {
  const c = verifyCityRef(ref); // 400 "Invalid city selection." for anything else
  return c.state ? `${c.name}, ${c.state}` : c.name;
}
/** The public form types the city as plain text (the search is not used there); an older client may still send a signed pick. Either way it is stored as text and the team reads it on review. */
function requestCity(raw: Record<string, unknown>, optional: boolean): string | null {
  if (raw.cityRef !== undefined && raw.cityRef !== null && raw.cityRef !== '') return cityLabel(raw.cityRef);
  if (raw.city === undefined || raw.city === null || raw.city === '') { if (optional) return null; throw bad('city is required.'); }
  return text(raw.city, 'city', 100);
}

/**
 * `verifiedEmail` is the address of the signed-in account, which Google already proved (sign-in needs a verified Google address). When the host types exactly that
 * address, no code is asked: the request starts as received and the team is told at once. Any other address, and every visitor who is not signed in, still gets the
 * emailed code, because typing an address someone else once verified proves nothing about the person typing it.
 */
export async function createWorkshopRequest(input: unknown, opts: { verifiedEmail?: string } = {}): Promise<WorkshopRequest & { alreadyVerified?: boolean; notified?: boolean }> {
  await purgeUnverifiedWorkshopRequests();
  const raw = obj(input);
  const phone = typeof raw.phone === 'string' ? normalizePhone(raw.phone) : undefined;
  if (!phone) throw bad('phone must be a valid Indian mobile number, e.g. 9989898999.');
  const email = typeof raw.email === 'string' ? raw.email.trim() : '';
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) throw bad('email must be a valid email address.');
  const l = parseListingFields(raw);
  if (l.mode === 'hybrid') throw bad('mode must be in_person or online.');
  const online = l.mode === 'online';
  const phonePublic = raw.phonePublic === true || raw.phonePublic === 'true';
  if ((online || l.kind === 'class') && !l.whatsapp && !l.instagram && !l.website && !phonePublic) throw bad(CLASS_CONTACT_MESSAGE);
  const startDate = isoDate(raw.startDate, 'startDate');
  // No end date given: a one-day event, so it ends on the start date. An online class's own end date (endsOn) is its end date, and blank means the start date too.
  const endDate = online && l.endsOn ? l.endsOn : raw.endDate === undefined || raw.endDate === null || raw.endDate === '' ? startDate : isoDate(raw.endDate, 'endDate');
  if (endDate < startDate) throw bad(online ? 'endsOn cannot be before startDate.' : 'endDate cannot be before startDate.');
  const startTime = optionalTime(raw.startTime, 'startTime') ?? (online ? l.schedule?.time : undefined);
  const endTime = online ? undefined : optionalTime(raw.endTime, 'endTime');
  if (startTime && endTime && endDate === startDate && endTime <= startTime) throw bad('endTime must be after startTime.');
  let priceType: 'FREE' | 'PAID'; let pricePaise: number | null;
  if (l.prices.length) { const c = priceCache(l.prices); priceType = c.type; pricePaise = c.type === 'PAID' ? c.pricePaise : null; }
  else if (online && raw.priceType === undefined) { priceType = 'FREE'; pricePaise = null; }
  else { priceType = oneOf(raw.priceType, 'priceType', ['FREE', 'PAID'] as const); pricePaise = priceType === 'PAID' ? int(raw.priceRupees, 'priceRupees', 1, 1_000_000) * 100 : null; }
  // The host's optional special price: needs a paid listing, lower than the normal (lowest) price, and an end that is still ahead.
  const discount = parseDiscount(raw.discountRupees === undefined || raw.discountRupees === null || raw.discountRupees === '' ? undefined : Number(raw.discountRupees) * 100, raw.discountUntil, priceType === 'PAID' ? pricePaise : null, { requireFuture: true, condition: raw.discountCondition });
  const seats = online || raw.seats === undefined || raw.seats === null || raw.seats === '' ? null : int(raw.seats, 'seats', 1, 100_000);
  if (l.topicId != null) {
    const [t] = await getDb().select({ id: workshopTopics.id }).from(workshopTopics).where(and(eq(workshopTopics.id, l.topicId), eq(workshopTopics.active, true)));
    if (!t) throw bad('topicId does not match a topic.');
  }
  const alreadyVerified = !!opts.verifiedEmail && opts.verifiedEmail.trim().toLowerCase() === email.toLowerCase();
  const [row] = await getDb().insert(workshopRequests).values({
    ...(alreadyVerified ? { status: 'received', verifiedAt: new Date() } : {}),
    hostName: text(raw.hostName, 'hostName', 150), contactName: text(raw.contactName, 'contactName', 100), phone: `+91${phone.slice(-10)}`, phonePublic, email,
    city: requestCity(raw, online), venue: online ? null : text(raw.venue, 'venue', 300), title: text(raw.title, 'title', 150),
    kind: l.kind, mode: l.mode, topicId: l.topicId, description: text(raw.description, 'description', 2000),
    startDate, endDate, startTime: startTime ?? null, endTime: endTime ?? null, seats, priceType, pricePaise, ...discount,
    instagram: l.instagram, website: l.website, notes: optionalText(raw.notes, 'notes', 2000) ?? null, images: requestImages(raw.images),
    // No end date: the classes end on the start date.
    endsOn: online ? l.endsOn ?? startDate : null, platform: online ? l.platform : null, schedule: online ? l.schedule : null, languages: l.languages, level: l.level,
    experience: l.experience, certifications: l.certifications, makes: l.makes, included: l.included, bring: l.bring, minAge: l.minAge, freeTrial: l.freeTrial, freeTrialDays: l.freeTrialDays, joinLink: online ? l.joinLink : null, whatsapp: l.whatsapp, prices: l.prices,
  }).returning();
  if (alreadyVerified) {
    const request = toRequest(row);
    return { ...request, alreadyVerified: true, notified: await notifyTeam(request, KIND_LABEL[request.kind]) };
  }
  try {
    await issueCode(row.id, row.email);
  } catch (e) {
    if (e instanceof ApiError && e.status === 503) {
      // Email cannot go out right now (not set up, or the provider refused). The visitor's details are good, so keep them for the admins
      // as a received request whose email is not confirmed, instead of failing the visitor over something they cannot fix.
      const [kept] = await getDb().update(workshopRequests).set({ status: 'received', codeHash: null, codeExpiresAt: null }).where(eq(workshopRequests.id, row.id)).returning();
      return toRequest(kept ?? { ...row, status: 'received' });
    }
    await getDb().delete(workshopRequests).where(eq(workshopRequests.id, row.id)); // anything else went wrong: keep no half-finished request
    throw e;
  }
  return toRequest(row);
}

/** Requests whose email was confirmed with the emailed code, plus ones kept as received because the code email could not be sent (see emailVerified). */
export async function listWorkshopRequests(): Promise<WorkshopRequest[]> {
  const rows = await getDb().select({ r: workshopRequests, listingStatus: workshops.status, startsAt: workshops.startsAt, endsOn: workshops.endsOn, kind: workshops.kind }).from(workshopRequests)
    .leftJoin(workshops, eq(workshops.id, workshopRequests.listedWorkshopId))
    .where(inArray(workshopRequests.status, ['received', 'listed', 'on_hold', 'archived']))
    .orderBy(desc(workshopRequests.createdAt), desc(workshopRequests.id));
  return Promise.all(rows.map(({ r, listingStatus, startsAt, endsOn, kind }) => withTopicName({
    ...toRequest(r),
    ...(listingStatus ? { listedStatus: listingStatus } : {}),
    // A listing that has ended no longer blocks another run of the request.
    ...(listingStatus && startsAt && kind ? { listedEnded: !isCurrent({ date: istParts(startsAt).date, endsOn, kind }) } : {}),
  })));
}

// ---- email verification: a 6-digit code, valid 10 minutes, 5 tries per code, 5 emails per request, 60 seconds between emails ----
// The code limits and helpers live in ./email-code, shared with the other forms that confirm an address.
export { CODE_TTL_MS, MAX_CODE_TRIES, MAX_CODE_SENDS, RESEND_AFTER_MS };

/** Makes a fresh code for the request, stores only its hash and emails it. Email not set up, or not sendable, is a 503 (a new request is then kept without a code, see createWorkshopRequest). */
async function issueCode(id: string, email: string): Promise<void> {
  const code = newCode();
  if (!(await mailConfigured())) throw new ApiError(503, 'Email verification is not set up yet. Please try again later.');
  const now = new Date();
  await getDb().update(workshopRequests).set({
    codeHash: hashCode(id, code), codeExpiresAt: new Date(now.getTime() + CODE_TTL_MS), codeAttempts: 0, codeSentAt: now, codeSends: sql`${workshopRequests.codeSends} + 1`,
  }).where(eq(workshopRequests.id, id));
  try {
    await sendMail({
      to: email, from: await otpSender(), replyTo: contactEmail(), // a reply to the no-reply address would go nowhere, so it goes to the team
      subject: 'Your Craftofy verification code',
      text: `Your Craftofy verification code is ${code}.\n\nIt expires in 10 minutes. If you did not ask to host a workshop on Craftofy, you can ignore this email.\n`,
    });
  } catch (e) {
    console.error('could not send the verification email:', (e as Error)?.message ?? 'error');
    throw new ApiError(503, 'We could not send the code right now. Please try again in a few minutes.');
  }
}

async function loadUnverified(id: unknown) {
  if (!isUuid(id)) throw new ApiError(404, 'Request not found.');
  const [row] = await getDb().select().from(workshopRequests).where(eq(workshopRequests.id, id));
  if (!row) throw new ApiError(404, 'Request not found.');
  return row;
}

/** Emails a new code. Allowed once a minute and at most 5 times per request. */
export async function resendWorkshopRequestCode(id: unknown): Promise<void> {
  const row = await loadUnverified(id);
  if (row.status !== 'unverified') throw new ApiError(409, 'This email is already verified.');
  if (row.codeSends >= MAX_CODE_SENDS) throw new ApiError(429, 'Too many codes sent. Please submit the form again.');
  if (row.codeSentAt && Date.now() - row.codeSentAt.getTime() < RESEND_AFTER_MS) throw new ApiError(429, 'Please wait a minute before asking for another code.');
  await issueCode(row.id, row.email);
}

/** Confirms the emailed code; the request then becomes visible to admins. Five wrong tries burn the code. */
/** `justConfirmed` is true only for the one call that checked the code and moved the request from unverified to received. */
export async function verifyWorkshopRequestCode(id: unknown, code: unknown): Promise<WorkshopRequest & { notified: boolean; justConfirmed: boolean }> {
  const row = await loadUnverified(id);
  if (row.status === 'received') return { ...toRequest(row), notified: false, justConfirmed: false };
  const given = typeof code === 'string' ? code.trim() : '';
  if (!/^\d{6}$/.test(given)) throw bad('code must be the 6 digits from the email.');
  if (!row.codeHash || !row.codeExpiresAt) throw new ApiError(400, 'Ask for a new code.');
  if (row.codeAttempts >= MAX_CODE_TRIES) throw new ApiError(429, 'Too many wrong codes. Ask for a new code.');
  if (row.codeExpiresAt.getTime() < Date.now()) throw new ApiError(400, 'That code has expired. Ask for a new code.');
  const db = getDb();
  if (!codeMatches(row.id, given, row.codeHash)) {
    await db.update(workshopRequests).set({ codeAttempts: sql`${workshopRequests.codeAttempts} + 1` }).where(eq(workshopRequests.id, row.id));
    throw new ApiError(400, 'That code is not right. Check the email and try again.');
  }
  const [done] = await db.update(workshopRequests).set({ status: 'received', verifiedAt: new Date(), codeHash: null, codeExpiresAt: null })
    .where(and(eq(workshopRequests.id, row.id), eq(workshopRequests.status, 'unverified'))).returning();
  const confirmed = toRequest(done ?? { ...row, status: 'received', verifiedAt: new Date() });
  // Only the call that confirmed it tells the team, so repeating the call never sends a second email.
  return { ...confirmed, notified: done ? await notifyTeam(confirmed, KIND_LABEL[confirmed.kind]) : false, justConfirmed: !!done };
}

/** Drops requests that never confirmed their email within a day. */
export async function purgeUnverifiedWorkshopRequests(): Promise<void> {
  await getDb().delete(workshopRequests).where(and(eq(workshopRequests.status, 'unverified'), lt(workshopRequests.createdAt, new Date(Date.now() - UNVERIFIED_KEEP_MS))));
}
