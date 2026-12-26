import { and, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { bad } from './validate';

/** Date and time filters for admin lists. Everything is India time (Asia/Kolkata); df/dt are YYYY-MM-DD, tf/tt are HH:MM. */
export type TimeFilter = { df?: string; dt?: string; tf?: string; tt?: string };

const IST_OFFSET_MS = 330 * 60_000; // India has no daylight saving: always UTC+05:30
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function realDate(v: string): boolean {
  const m = DATE_RE.exec(v);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

export function parseTimeFilter(params: URLSearchParams): TimeFilter {
  const out: TimeFilter = {};
  for (const k of ['df', 'dt'] as const) {
    const v = params.get(k);
    if (!v) continue;
    if (!realDate(v)) throw bad(`${k} must be a date like 2026-12-31.`);
    out[k] = v;
  }
  for (const k of ['tf', 'tt'] as const) {
    const v = params.get(k);
    if (!v) continue;
    if (!TIME_RE.test(v)) throw bad(`${k} must be a time like 09:30.`);
    out[k] = v;
  }
  return out;
}

/** WHERE condition for a timestamptz column: the India date and the India time of day. undefined when nothing is filtered. */
export function istConditions(column: AnyColumn, f: TimeFilter): SQL | undefined {
  const local = sql`(${column} AT TIME ZONE 'Asia/Kolkata')`;
  const parts: SQL[] = [];
  if (f.df) parts.push(sql`${local}::date >= ${f.df}::date`);
  if (f.dt) parts.push(sql`${local}::date <= ${f.dt}::date`);
  if (f.tf) parts.push(sql`${local}::time >= ${f.tf}::time`);
  if (f.tt) parts.push(sql`${local}::time <= ${f.tt}::time`);
  return parts.length ? and(...parts) : undefined;
}

/** The UTC instant at which the India calendar day containing `now` began. */
export function istDayStart(now: Date = new Date()): Date {
  const local = new Date(now.getTime() + IST_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - IST_OFFSET_MS);
}

/** The UTC instant at which the India calendar month containing `now` began. */
export function istMonthStart(now: Date = new Date()): Date {
  const local = new Date(now.getTime() + IST_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - IST_OFFSET_MS);
}
