import { and, count, desc, eq, gte, inArray, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import { getDb } from '../db/client';
import { workshopRepeatRequests as T, workshops } from '../db/schema';
import { hostEmailFor } from './booking-notify';
import { hostConfig } from './hosts';
import { CODE_TTL_MS, MAX_CODE_SENDS, MAX_CODE_TRIES, RESEND_AFTER_MS, UNVERIFIED_KEEP_MS, codeMatches, hashCode, isUuid, newCode } from './email-code';
import { ApiError } from './errors';
import { istParts } from './ist';
import { mailConfigured, sendMail } from './mailer';
import { hasLink } from './product-enquiry';
import { KIND_ASKED, MAX_EMAIL, MAX_MESSAGE, MAX_NAME, REPEAT_KINDS, type AdminRepeatRequest, type MailState, type RepeatKind, type RepeatRequest } from './repeat-requests-shared';
import { otpSender } from './settings';
import { contactEmail, siteUrl } from './site';
import { EMAIL_RE, bad, obj, oneOf, optionalPhone, optionalText, text } from './validate';
import { isCurrent } from './workshop-listing';
import { teamRecipients } from './workshop-notify';

const DAY_MS = 24 * 60 * 60_000;
const KEEP_MS = 365 * DAY_MS; // twelve months
const MAX_PER_WORKSHOP_PER_DAY = 20; // verified requests: a host's inbox cannot be flooded
const MAX_PER_PERSON_PER_WORKSHOP_PER_DAY = 2; // one per choice
const MAX_CODE_EMAILS_PER_ADDRESS_PER_DAY = 3; // code emails to one mailbox, resends included: the form cannot be used to mail-bomb a stranger
const NO_CODE = 'We could not send the code right now. Please try again in a few minutes.';

/** One mailbox, however it is typed: no +tag, and no dots at Gmail (which ignores them). Used to count codes sent to a person, so variants of an address cannot dodge the limit. */
export function canonicalAddress(email: string): string {
  const [local = '', rawDomain = ''] = email.toLowerCase().split('@');
  const domain = rawDomain.replace(/\.+$/, ''); // "example.com." is the same host as "example.com"
  const bare = local.split('+')[0];
  const gmail = domain === 'gmail.com' || domain === 'googlemail.com';
  return `${gmail ? bare.replace(/\./g, '') : bare}@${gmail ? 'gmail.com' : domain}`;
}

const oneLine = (v: string) => v.replace(/[\r\n\u2028\u2029\u0085]+/g, ' ').trim();
const tidy = (v: string) => v.replace(/\r\n?|[\u2028\u2029\u0085]/g, '\n');
/** A visitor's message goes in the mail indented, so none of its lines can pass for the Name or Email line of the mail itself. */
const indented = (v: string) => tidy(v).replace(/\n/g, '\n  ');
const since = (ms: number) => new Date(Date.now() - ms);

// What a host may be shown: every column except the phone number, which is for admins only and is never even selected for a host.
const hostCols = {
  id: T.id, createdAt: T.createdAt, workshopId: T.workshopId, workshopTitle: T.workshopTitle, kind: T.kind, name: T.name, email: T.email,
  message: T.message, mailState: T.mailState, closedAt: T.closedAt,
};
type HostRow = { id: string; createdAt: Date; workshopId: string; workshopTitle: string; kind: string; name: string; email: string; message: string | null; mailState: string; closedAt: Date | null };
const toRequest = (r: HostRow): RepeatRequest => ({
  id: r.id, createdAt: r.createdAt.toISOString(), workshopId: r.workshopId, workshopTitle: r.workshopTitle, kind: r.kind as RepeatKind,
  name: r.name, email: r.email, message: r.message, mailState: r.mailState as MailState, closedAt: r.closedAt ? r.closedAt.toISOString() : null,
});

/** The email the host (or, when no host address is known, the team) gets once the visitor's address is confirmed. Takes no phone number: it cannot leak one. */
export function repeatRequestMail(r: { name: string; email: string; kind: RepeatKind; message: string | null }, w: { id: string; title: string }, origin: string = hostConfig().dashboardOrigin ?? siteUrl()): { subject: string; text: string } {
  const title = oneLine(w.title), name = oneLine(r.name);
  return {
    subject: r.kind === 'again' ? `Someone asked you to run “${title}” again` : `Someone asked you when the next “${title}” is`,
    text: [
      `${name} would like to join “${title}”, which has ended.\n\n`,
      `Asked: ${KIND_ASKED[r.kind]}\n`,
      r.message ? `Message: ${indented(r.message)}\n` : '',
      `Name: ${name}\nEmail: ${oneLine(r.email)}\n`,
      `\n${name}'s email address was confirmed with a one-time code.\n`,
      `\nReply to this email to answer ${name.split(' ')[0]} directly. Craftofy takes no payment and stays out of the conversation.\n`,
      `\nAll requests for this workshop: ${origin}/dashboard/workshops/${w.id}/bookings\n`,
    ].join(''),
  };
}

/** How many code emails went to this mailbox in the last day (all requests, +tags and Gmail dots counted as one mailbox). */
async function codeEmailsSentTo(email: string): Promise<number> {
  const domain = canonicalAddress(email).split('@')[1];
  const domains = domain === 'gmail.com' ? ['gmail.com', 'googlemail.com'] : [domain];
  const like = (d: string) => `%@${d.replace(/[\\%_]/g, '\\$&')}%`; // a prefix match, so a trailing dot is found too; the exact check is the canonical comparison below
  const rows = await getDb().select({ email: T.email, sends: T.codeSends }).from(T).where(and(or(...domains.map(d => sql`lower(${T.email}) like ${like(d)}`)), gte(T.createdAt, since(DAY_MS))));
  return rows.filter(r => canonicalAddress(r.email) === canonicalAddress(email)).reduce((n, r) => n + r.sends, 0);
}

/** Makes a fresh code for the request, stores only its hash and emails it to the address the visitor typed. */
async function issueCode(id: string, email: string): Promise<void> {
  if (!(await mailConfigured())) throw new ApiError(503, NO_CODE);
  const code = newCode(), now = new Date();
  await getDb().update(T).set({ codeHash: hashCode(id, code), codeExpiresAt: new Date(now.getTime() + CODE_TTL_MS), codeAttempts: 0, codeSentAt: now }).where(eq(T.id, id));
  try {
    await sendMail({
      to: email, from: await otpSender(), replyTo: contactEmail(),
      subject: 'Your Craftofy verification code',
      text: `Your Craftofy verification code is ${code}.\n\nIt expires in 10 minutes. If you did not ask to pre-book on Craftofy, you can ignore this email.\n`,
    });
    await getDb().update(T).set({ codeSends: sql`${T.codeSends} + 1` }).where(eq(T.id, id)); // a failed send does not use one up
  } catch (e) {
    console.error('could not send the verification email:', (e as Error)?.message ?? 'error');
    throw new ApiError(503, NO_CODE);
  }
}

/** Saves a request as unverified and emails a code to confirm the address. A repeat of the same confirmed request within a day is already sent (`needsCode: false`). */
export async function createRepeatRequest(input: unknown): Promise<{ id: string; needsCode: boolean }> {
  const b = obj(input);
  const kind = oneOf(b.kind, 'kind', REPEAT_KINDS);
  const name = oneLine(text(b.name, 'name', MAX_NAME));
  const email = text(b.email, 'email', MAX_EMAIL).toLowerCase();
  // Plain addresses only: mail libraries read `<a@b.c>1`, `(1)a@b.c`, `a@b.c(2)`, `1,a@b.c` or a quoted address as a@b.c, which would dodge the per-mailbox limit.
  if (!EMAIL_RE.test(email) || /[<>(),;:[\]\\"]/.test(email)) throw bad('email must be a valid email address.');
  const message = optionalText(b.message, 'message', MAX_MESSAGE);
  const phone = optionalPhone(b.phone, 'phone') ?? null;
  // A visitor's address is not confirmed yet, so their own words cannot carry links (a stranger's link in a Craftofy mail is a phishing vehicle).
  if (hasLink(`${name}\n${message ?? ''}`)) throw bad('Links and web addresses are not allowed here. Remove them (and put a space after full stops).');

  const workshopId = typeof b.workshopId === 'string' && /^w\d+$/.test(b.workshopId) ? b.workshopId : '';
  const db = getDb();
  const [w] = workshopId ? await db.select({ id: workshops.id, title: workshops.title, status: workshops.status, kind: workshops.kind, startsAt: workshops.startsAt, endsOn: workshops.endsOn }).from(workshops).where(eq(workshops.id, workshopId)) : [];
  if (!w || w.status !== 'APPROVED') throw new ApiError(404, 'Workshop not found.');
  if (isCurrent({ date: istParts(w.startsAt).date, endsOn: w.endsOn, kind: w.kind })) throw new ApiError(409, 'This workshop has not ended yet.');

  const day = since(DAY_MS);
  const same = and(eq(T.workshopId, w.id), eq(T.email, email), eq(T.kind, kind), gte(T.createdAt, day));
  const [done] = await db.select({ id: T.id }).from(T).where(and(same, isNotNull(T.verifiedAt))).limit(1);
  if (done) return { id: done.id, needsCode: false };

  const n = async (where: ReturnType<typeof and>) => (await db.select({ n: count() }).from(T).where(where))[0].n;
  if (await n(and(eq(T.workshopId, w.id), isNotNull(T.verifiedAt), gte(T.createdAt, day))) >= MAX_PER_WORKSHOP_PER_DAY
    || await n(and(eq(T.workshopId, w.id), eq(T.email, email), isNotNull(T.verifiedAt), gte(T.createdAt, day))) >= MAX_PER_PERSON_PER_WORKSHOP_PER_DAY) throw new ApiError(429, 'Too many requests.');

  // Pressing Continue again (after Back) re-uses the waiting request instead of making another one.
  const [waiting] = await db.select().from(T).where(and(same, isNull(T.verifiedAt))).limit(1);
  if (waiting) {
    if (waiting.codeSends >= MAX_CODE_SENDS) throw new ApiError(429, 'Too many codes sent. Please try again tomorrow.');
    // Changed details get a new code, so a code that went to the address earlier cannot confirm what someone else typed since.
    const changed = name !== waiting.name || phone !== waiting.phone || (message ?? null) !== waiting.message;
    if (changed) await db.update(T).set({ name, phone, message: message ?? null }).where(eq(T.id, waiting.id));
    if (changed || !waiting.codeSentAt || Date.now() - waiting.codeSentAt.getTime() >= RESEND_AFTER_MS) {
      if (await codeEmailsSentTo(email) >= MAX_CODE_EMAILS_PER_ADDRESS_PER_DAY) throw new ApiError(429, 'Too many codes sent to this address. Please try again tomorrow.');
      await issueCode(waiting.id, email);
    }
    return { id: waiting.id, needsCode: true };
  }
  if (await codeEmailsSentTo(email) >= MAX_CODE_EMAILS_PER_ADDRESS_PER_DAY) throw new ApiError(429, 'Too many requests.');

  await purgeOldRepeatRequests();
  const [row] = await db.insert(T).values({ workshopId: w.id, workshopTitle: w.title, kind, name, email, phone, message: message ?? null }).returning({ id: T.id });
  try { await issueCode(row.id, email); } catch (e) { await db.delete(T).where(eq(T.id, row.id)); throw e; } // no code, no request
  return { id: row.id, needsCode: true };
}

async function load(id: unknown) {
  if (!isUuid(id)) throw new ApiError(404, 'Request not found.');
  const [row] = await getDb().select().from(T).where(eq(T.id, id));
  if (!row) throw new ApiError(404, 'Request not found.');
  return row;
}

/** Emails a new code. Allowed once a minute and at most 5 times per request. */
export async function resendRepeatRequestCode(id: unknown): Promise<void> {
  const row = await load(id);
  if (row.verifiedAt) throw new ApiError(409, 'This email is already verified.');
  if (row.codeSends >= MAX_CODE_SENDS) throw new ApiError(429, 'Too many codes sent. Please submit the form again.');
  if (row.codeSentAt && Date.now() - row.codeSentAt.getTime() < RESEND_AFTER_MS) throw new ApiError(429, 'Please wait a minute before asking for another code.');
  if (await codeEmailsSentTo(row.email) >= MAX_CODE_EMAILS_PER_ADDRESS_PER_DAY) throw new ApiError(429, 'Too many codes sent to this address. Please try again tomorrow.');
  await issueCode(row.id, row.email);
}

/** Emails the host (or the team when the host has no address) and records how it went. Never throws: the request is already saved. */
async function tellTheHost(row: { id: string; workshopId: string; workshopTitle: string; name: string; email: string; kind: string; message: string | null }): Promise<MailState> {
  let state: MailState = 'not_sent';
  try {
    const host = await hostEmailFor(row.workshopId);
    const to = host ?? await teamRecipients();
    if (to.length && await mailConfigured()) {
      await sendMail({ to, ...repeatRequestMail({ name: row.name, email: row.email, kind: row.kind as RepeatKind, message: row.message }, { id: row.workshopId, title: row.workshopTitle }), replyTo: row.email });
      state = host ? 'sent' : 'sent_to_team';
    }
  } catch (e) {
    console.error('could not email the host about repeat request', row.id, (e as Error)?.message ?? 'error');
  }
  await getDb().update(T).set({ mailState: state }).where(eq(T.id, row.id));
  return state;
}

/** Confirms the emailed code; the request then reaches the host. Five wrong tries burn the code. `justConfirmed` is true only for the one call that did it. */
export async function verifyRepeatRequestCode(id: unknown, code: unknown): Promise<{ justConfirmed: boolean; mailState: MailState }> {
  const row = await load(id);
  if (row.verifiedAt) return { justConfirmed: false, mailState: row.mailState as MailState };
  const given = typeof code === 'string' ? code.trim() : '';
  if (!/^\d{6}$/.test(given)) throw bad('code must be the 6 digits from the email.');
  if (!row.codeHash || !row.codeExpiresAt) throw new ApiError(400, 'Ask for a new code.');
  if (row.codeExpiresAt.getTime() < Date.now()) throw new ApiError(400, 'That code has expired. Ask for a new code.');
  const db = getDb();
  // The try is counted before the code is compared, in one statement, so parallel guesses cannot all slip under the limit.
  const [tried] = await db.update(T).set({ codeAttempts: sql`${T.codeAttempts} + 1` })
    .where(and(eq(T.id, row.id), isNull(T.verifiedAt), lt(T.codeAttempts, MAX_CODE_TRIES))).returning({ hash: T.codeHash });
  if (!tried) {
    const [now] = await db.select({ verifiedAt: T.verifiedAt, mailState: T.mailState }).from(T).where(eq(T.id, row.id));
    if (now?.verifiedAt) return { justConfirmed: false, mailState: now.mailState as MailState }; // another call confirmed it a moment ago
    throw new ApiError(429, 'Too many wrong codes. Ask for a new code.');
  }
  if (!tried.hash || !codeMatches(row.id, given, tried.hash)) throw new ApiError(400, 'That code is not right. Check the email and try again.');
  const [done] = await db.update(T).set({ verifiedAt: new Date(), codeHash: null, codeExpiresAt: null }).where(and(eq(T.id, row.id), isNull(T.verifiedAt))).returning();
  if (!done) return { justConfirmed: false, mailState: row.mailState as MailState }; // another call confirmed it first, and it sends the mail
  return { justConfirmed: true, mailState: await tellTheHost(done) };
}

/** Every confirmed request, newest first, with the phone number: admins only. */
export async function listRepeatRequestsAdmin(): Promise<AdminRepeatRequest[]> {
  await purgeOldRepeatRequests();
  const rows = await getDb().select().from(T).where(isNotNull(T.verifiedAt)).orderBy(desc(T.createdAt), desc(T.id));
  return rows.map(r => ({ ...toRequest(r), phone: r.phone }));
}

/** One workshop's open confirmed requests, newest first, for its host. Never reads the phone column. */
export async function listRepeatRequestsFor(workshopId: string): Promise<RepeatRequest[]> {
  const rows = await getDb().select(hostCols).from(T).where(and(eq(T.workshopId, workshopId), isNotNull(T.verifiedAt), isNull(T.closedAt))).orderBy(desc(T.createdAt), desc(T.id));
  return rows.map(toRequest);
}

/** An admin marks a request closed (handled) or opens it again. */
export async function setRepeatRequestClosed(id: unknown, closed: boolean): Promise<AdminRepeatRequest> {
  if (!isUuid(id)) throw new ApiError(404, 'Request not found.');
  const [row] = await getDb().update(T).set({ closedAt: closed ? new Date() : null }).where(and(eq(T.id, id), isNotNull(T.verifiedAt))).returning();
  if (!row) throw new ApiError(404, 'Request not found.');
  return { ...toRequest(row), phone: row.phone };
}

/** Drops requests that never confirmed their email within a day, and any request older than twelve months. */
export async function purgeOldRepeatRequests(): Promise<void> {
  await getDb().delete(T).where(or(and(isNull(T.verifiedAt), lt(T.createdAt, since(UNVERIFIED_KEEP_MS))), lt(T.createdAt, since(KEEP_MS))));
}

/** The host name of each listed workshop, for the admin tab. */
export async function listWorkshopHostNames(ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const rows = await getDb().select({ id: workshops.id, host: workshops.hostName }).from(workshops).where(inArray(workshops.id, ids));
  return Object.fromEntries(rows.map(r => [r.id, r.host]));
}
