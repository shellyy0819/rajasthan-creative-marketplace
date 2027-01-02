import { istParts, istToDate } from './ist';
import { money } from './money';
import { bad, optionalText } from './validate';

/**
 * An optional special price a host offers on a paid workshop or class, with an optional end (date and time, India time). It stands in for the normal "from" price
 * while it is valid, and the page reverts to the normal price by itself when the time passes (decided on every read from the clock, like "ended").
 */
/** `discountCondition` is the host's own words for when the special price applies ("bring one more person", "book before 5 Jan"). It is shown beside the price; nothing checks it. */
export type Discount = { discountPricePaise: number | null; discountUntil: Date | null; discountCondition: string | null };
export const NO_DISCOUNT: Discount = { discountPricePaise: null, discountUntil: null, discountCondition: null };
export const MAX_CONDITION = 200;

const LOCAL_RE = /^(\d{4}-\d{2}-\d{2})[T ]([01]\d|2[0-3]):([0-5]\d)$/;
const blank = (v: unknown) => v === undefined || v === null || v === '';

/** A time the form typed ("2026-12-31T18:00", India time) or an ISO time with its zone (what the API stored and gave back). */
function parseUntil(v: unknown): Date {
  const s = typeof v === 'string' ? v.trim() : v instanceof Date ? v.toISOString() : '';
  const local = LOCAL_RE.exec(s);
  const d = local ? istToDate(local[1], `${local[2]}:${local[3]}`) : /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/.test(s) ? new Date(s) : new Date(NaN);
  if (Number.isNaN(d.getTime())) throw bad('discountUntil must be a date and time, like 2026-12-31 18:00.');
  return d;
}

/**
 * Checks the discount fields against the normal price it replaces (`normalPaise`: the lowest paid price, null for a free listing).
 * `pricePaise` is in paise; `until` is optional on its own, but a time without a price means nothing, so it is refused.
 * `requireFuture` is for a host sending one in: an end already past is a mistake. An admin editing keeps an old one as it is.
 * `opts.condition` is the optional note of when it applies (up to 200 characters); like the date, it means nothing without a price.
 */
export function parseDiscount(pricePaise: unknown, until: unknown, normalPaise: number | null, opts: { requireFuture: boolean; now?: Date; condition?: unknown } = { requireFuture: false }): Discount {
  const condition = optionalText(opts.condition, 'discountCondition', MAX_CONDITION) ?? null;
  if (blank(pricePaise)) {
    if (!blank(until)) throw bad('discountUntil needs the discounted price as well. Add the price, or clear the date.');
    if (condition) throw bad('discountCondition needs the discounted price as well. Add the price, or clear the condition.');
    return NO_DISCOUNT;
  }
  const n = typeof pricePaise === 'number' ? pricePaise : typeof pricePaise === 'string' && /^\d+$/.test(pricePaise.trim()) ? Number(pricePaise) : NaN;
  if (!Number.isInteger(n) || n < 100 || n > 10_000_000) throw bad('discountRupees must be a whole number of rupees, 1 or more.');
  if (normalPaise === null || normalPaise <= 0) throw bad('discountRupees: a free listing has no price to discount.');
  if (n >= normalPaise) throw bad(`discountRupees must be lower than the normal price (Rs. ${normalPaise / 100}).`);
  const end = blank(until) ? null : parseUntil(until);
  if (end && opts.requireFuture && end.getTime() <= (opts.now ?? new Date()).getTime()) throw bad('discountUntil must be a date and time in the future.');
  return { discountPricePaise: n, discountUntil: end, discountCondition: condition };
}

type Priced = { type: 'FREE' | 'PAID'; pricePaise: number; discountPricePaise?: number | null; discountUntil?: string | Date | null; discountCondition?: string | null };
/** The discount to show right now: a price (paise), when it ends (ISO, or null for "until further notice") and the host's condition if any. Null when none, ended, or not lower than the normal price. */
export function activeDiscount(w: Priced, now = new Date()): { paise: number; until: string | null; condition: string | null } | null {
  if (w.discountPricePaise == null || w.type !== 'PAID' || w.discountPricePaise >= w.pricePaise) return null;
  const until = w.discountUntil == null ? null : new Date(w.discountUntil);
  if (until && until.getTime() <= now.getTime()) return null;
  return { paise: w.discountPricePaise, until: until ? until.toISOString() : null, condition: w.discountCondition?.trim() || null };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "31 Dec, 6:00 pm" in India time. */
export function discountUntilLabel(iso: string): string {
  const { date, time } = istParts(new Date(iso));
  const [, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return `${d} ${MONTHS[m - 1]}, ${h % 12 === 0 ? 12 : h % 12}:${String(min).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}
/** "Special price Rs. 999 till 31 Dec, 6:00 pm" or "Special price Rs. 999". */
export const discountSentence = (d: { paise: number; until: string | null }) => `Special price ${money(d.paise)}${d.until ? ` till ${discountUntilLabel(d.until)}` : ''}`;
