// Small pure formatters for the seller analytics view. Dates are ISO YYYY-MM-DD strings read as UTC days.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MINUS = '−';

/** "23 Dec 2026", or "23 Dec" without the year. */
export function fmtDay(iso: string, withYear = true): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return '—';
  const out = `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? ''}`.trim();
  return withYear ? `${out} ${m[1]}` : out;
}

export const fmtInt = (n: number): string => Math.round(Number.isFinite(n) ? n : 0).toLocaleString('en-IN');

const oneDecimal = (n: number) => String(Math.round(n * 10) / 10);

export type Change = { text: string; tone: 'up' | 'down' | 'flat' };

/** Percentage change on the previous total. A zero previous total is "new" (not Infinity), nothing on both sides is "—". */
export function changeOf(current: number, previous: number): Change {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return { text: '—', tone: 'flat' };
  if (previous === 0) return current > 0 ? { text: 'new', tone: 'up' } : { text: '—', tone: 'flat' };
  const pct = Math.round(((current - previous) / previous) * 1000) / 10;
  if (pct === 0) return { text: '0%', tone: 'flat' };
  return { text: `${pct > 0 ? '+' : MINUS}${oneDecimal(Math.abs(pct))}%`, tone: pct > 0 ? 'up' : 'down' };
}

/** Contact rate (a fraction) as a percentage, e.g. 0.125 -> "12.5%". */
export const fmtRate = (fraction: number): string => `${oneDecimal((Number.isFinite(fraction) ? fraction : 0) * 100)}%`;

/** Change of the contact rate in percentage points; a change of a percentage is clearer in points than in percent. */
export function rateChangeOf(current: number, previous: number): Change {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || (current === 0 && previous === 0)) return { text: '—', tone: 'flat' };
  const pts = Math.round((current - previous) * 1000) / 10;
  if (pts === 0) return { text: '0 pt', tone: 'flat' };
  return { text: `${pts > 0 ? '+' : MINUS}${oneDecimal(Math.abs(pts))} pt`, tone: pts > 0 ? 'up' : 'down' };
}

/** Average seconds on a page: "—" when none was recorded, "42 s" under a minute, "1 m 15 s" above. */
export function fmtSeconds(s: number | null): string {
  if (s === null || !Number.isFinite(s)) return '—';
  const t = Math.max(0, Math.round(s));
  return t < 60 ? `${t} s` : `${Math.floor(t / 60)} m ${t % 60} s`;
}
