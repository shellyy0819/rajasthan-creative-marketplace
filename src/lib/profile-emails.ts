import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { and, eq, lt, lte, or, sql } from 'drizzle-orm';
import { getDb } from '../db/client';
import { emailChangeRequests, sellerProfiles } from '../db/schema';
import { ApiError } from './errors';
import { mailConfigured, sendMail } from './mailer';
import { assertEmail, otpSender } from './settings';
import { contactEmail } from './site';
import type { SellerProfile } from './types';
import { getProfileById } from './users';
import { bad, obj } from './validate';
import { CODE_TTL_MS, MAX_CODE_SENDS, MAX_CODE_TRIES, RESEND_AFTER_MS } from './workshop-requests';

/**
 * A seller changing the public email (shown to customers) or the private one (only Craftofy sees it). The change happens only after the
 * 6-digit code mailed to the NEW address is typed back: same limits as the host-a-workshop code (10 minutes, 5 tries, 5 emails, a minute apart).
 */
export type EmailKind = 'public' | 'private';
const KINDS: readonly EmailKind[] = ['public', 'private'];
const COLUMN = { public: 'publicEmail', private: 'privateEmail' } as const;

const asKind = (v: unknown): EmailKind => {
  if (!KINDS.includes(v as EmailKind)) throw bad('kind must be public or private.');
  return v as EmailKind;
};
function secret(): string {
  const s = process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error('NEXTAUTH_SECRET is not set; cannot hash verification codes.');
  return s;
}
/** The hash covers the person, the kind and the address, so a code only ever confirms the exact change it was mailed for. */
const hashCode = (userId: string, kind: EmailKind, email: string, code: string) =>
  createHmac('sha256', secret()).update(`${userId}:${kind}:${email}:${code}`).digest('hex');

/** The cap of MAX_CODE_SENDS emails counts the emails of the last hour. */
const SENDS_WINDOW_MS = 60 * 60_000;
const LABEL = { public: 'public', private: 'private' } as const;

/**
 * Mails a code to the new address. Nothing changes until `confirmEmailChange`. Returns the address the code went to.
 * `verifiedEmail` is the account's own sign-in address, already proven by Google: asking for that very address saves it at once with no code (`profile` comes back).
 * Any other address, even one a workshop request once verified, still needs its own code, because the code is what proves this seller can read that mailbox.
 */
export async function requestEmailChange(userId: string, kindIn: unknown, input: unknown, verifiedEmail?: string): Promise<{ sentTo: string; profile?: SellerProfile }> {
  const kind = asKind(kindIn);
  const email = assertEmail(obj(input).email).toLowerCase();
  const db = getDb();
  const [profile] = await db.select().from(sellerProfiles).where(eq(sellerProfiles.userId, userId));
  if (!profile) throw new ApiError(404, 'Profile not found.');
  if ((profile[COLUMN[kind]] ?? '').trim().toLowerCase() === email) throw bad(`That is already your ${LABEL[kind]} email.`);
  if (verifiedEmail && verifiedEmail.trim().toLowerCase() === email) {
    await db.update(sellerProfiles).set({ [COLUMN[kind]]: email }).where(eq(sellerProfiles.userId, userId));
    await db.delete(emailChangeRequests).where(and(eq(emailChangeRequests.userId, userId), eq(emailChangeRequests.kind, kind))); // a code still waiting for another address is no longer wanted
    return { sentTo: email, profile: await getProfileById(userId) };
  }
  if (!(await mailConfigured())) throw new ApiError(503, 'Email verification is not set up yet. Please try again later.');

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const now = new Date();
  const fresh = {
    newEmail: email, codeHash: hashCode(userId, kind, email, code), codeExpiresAt: new Date(now.getTime() + CODE_TTL_MS), codeAttempts: 0, codeSentAt: now,
  };
  const minuteAgo = new Date(now.getTime() - RESEND_AFTER_MS), hourAgo = new Date(now.getTime() - SENDS_WINDOW_MS);
  // One statement decides: a first request inserts; a repeat updates only when a minute has passed and fewer than 5 emails went out.
  const [row] = await db.insert(emailChangeRequests).values({ userId, kind, ...fresh })
    .onConflictDoUpdate({
      target: [emailChangeRequests.userId, emailChangeRequests.kind],
      // The count starts again an hour after the last email, so five sends never lock a seller out for good.
      set: { ...fresh, codeSends: sql`case when ${emailChangeRequests.codeSentAt} <= ${hourAgo} then 1 else ${emailChangeRequests.codeSends} + 1 end` },
      setWhere: and(lte(emailChangeRequests.codeSentAt, minuteAgo), or(lt(emailChangeRequests.codeSends, MAX_CODE_SENDS), lte(emailChangeRequests.codeSentAt, hourAgo))),
    }).returning({ id: emailChangeRequests.id });
  if (!row) {
    const [cur] = await db.select().from(emailChangeRequests).where(and(eq(emailChangeRequests.userId, userId), eq(emailChangeRequests.kind, kind)));
    if (cur && cur.codeSends >= MAX_CODE_SENDS) throw new ApiError(429, 'Too many codes sent. Please try again later.');
    throw new ApiError(429, 'Please wait a minute before asking for another code.');
  }
  try {
    await sendMail({
      to: email, from: await otpSender(), replyTo: contactEmail(), // a reply to the no-reply address would go nowhere, so it goes to the team
      subject: 'Your Craftofy verification code',
      text: `Your Craftofy verification code is ${code}.\n\nIt expires in 10 minutes. If you did not ask to change your ${LABEL[kind]} email on Craftofy, you can ignore this email.\n`,
    });
  } catch (e) {
    console.error('could not send the verification email:', (e as Error)?.message ?? 'error');
    await db.delete(emailChangeRequests).where(eq(emailChangeRequests.id, row.id)); // no email went out, so no code is waiting
    throw new ApiError(503, 'We could not send the code right now. Please try again in a few minutes.');
  }
  return { sentTo: email };
}

/** Checks the code and, if right, saves the new address. Five wrong tries burn the code. Returns the seller's profile. */
export async function confirmEmailChange(userId: string, kindIn: unknown, input: unknown): Promise<SellerProfile> {
  const kind = asKind(kindIn);
  const given = typeof obj(input).code === 'string' ? (obj(input).code as string).trim() : '';
  if (!/^\d{6}$/.test(given)) throw bad('code must be the 6 digits from the email.');
  const db = getDb();
  const [row] = await db.select().from(emailChangeRequests).where(and(eq(emailChangeRequests.userId, userId), eq(emailChangeRequests.kind, kind)));
  if (!row) throw new ApiError(400, 'Ask for a new code.');
  if (row.codeAttempts >= MAX_CODE_TRIES) throw new ApiError(429, 'Too many wrong codes. Ask for a new code.');
  if (row.codeExpiresAt.getTime() < Date.now()) throw new ApiError(400, 'That code has expired. Ask for a new code.');
  const a = Buffer.from(hashCode(userId, kind, row.newEmail, given)), b = Buffer.from(row.codeHash);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    await db.update(emailChangeRequests).set({ codeAttempts: sql`${emailChangeRequests.codeAttempts} + 1` }).where(eq(emailChangeRequests.id, row.id));
    throw new ApiError(400, 'That code is not right. Check the email and try again.');
  }
  await db.transaction(async tx => {
    // Deleting the pending change is what spends the code: of two simultaneous confirmations only one gets the row back.
    const [spent] = await tx.delete(emailChangeRequests).where(eq(emailChangeRequests.id, row.id)).returning({ id: emailChangeRequests.id });
    if (!spent) throw new ApiError(400, 'Ask for a new code.');
    const done = await tx.update(sellerProfiles).set({ [COLUMN[kind]]: row.newEmail }).where(eq(sellerProfiles.userId, userId)).returning({ id: sellerProfiles.userId });
    if (!done.length) throw new ApiError(404, 'Profile not found.');
  });
  return getProfileById(userId);
}
