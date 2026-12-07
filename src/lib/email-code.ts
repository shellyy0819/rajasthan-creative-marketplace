import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

// The emailed 6-digit code, shared by every form that confirms an address: valid 10 minutes, 5 tries per code, 5 emails per request, 60 seconds between emails.
export const CODE_TTL_MS = 10 * 60_000;
export const MAX_CODE_TRIES = 5;
export const MAX_CODE_SENDS = 5;
export const RESEND_AFTER_MS = 60_000;
/** A request that never confirms its email is dropped after a day. */
export const UNVERIFIED_KEEP_MS = 24 * 60 * 60_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

function secret(): string {
  const s = process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error('NEXTAUTH_SECRET is not set; cannot hash verification codes.');
  return s;
}

/** A fresh six-digit code, zero-padded. */
export const newCode = (): string => String(randomInt(0, 1_000_000)).padStart(6, '0');

/** Only this hash is stored, never the code. */
export const hashCode = (id: string, code: string): string => createHmac('sha256', secret()).update(`${id}:${code}`).digest('hex');

/** Does `given` hash to the stored hash for this request? Compared in constant time. */
export function codeMatches(id: string, given: string, hash: string): boolean {
  const a = Buffer.from(hashCode(id, given)), b = Buffer.from(hash);
  return a.length === b.length && timingSafeEqual(a, b);
}
