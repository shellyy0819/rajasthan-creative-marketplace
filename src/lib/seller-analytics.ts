import { sql } from 'drizzle-orm';
import { getDb } from '../db/client';
import { ageDays, coverageStartOf, periodFrom, periodStatuses, PERIODS, type PeriodKey, type PeriodStatus } from './analytics-coverage';
import { CONTACT_METHODS, type ContactMethod } from './seller-engagement';

export type Totals = { visitors: number; contacts: number; likes: number; contactRate: number };
export type ListingStat = {
  id: string; kind: 'product' | 'workshop'; name: string;
  visitors: number; visitorsPrev: number | null; contacts: number;
  /** Products only: likes created in the window. Null for a workshop (it cannot be liked). */
  likes: number | null;
  /** Products only: average visible seconds per visitor-day with time recorded, null when none was recorded. Null for a workshop. */
  avgSeconds: number | null;
};
export type AnalyticsReport = {
  sellerId: string; today: string; coverageStart: string | null; ageDays: number;
  periods: PeriodStatus[]; period: PeriodKey | null;
  current: Totals | null; previous: Totals | null;
  series: { day: string; visitors: number; contacts: number; likes: number }[];
  channels: { method: ContactMethod; clicks: number }[];
  best: (ListingStat & { windowDays: 7 }) | null;
  listings: ListingStat[];
};

const DAY_MS = 86_400_000;
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const BEST_DAYS = 7;

const totalsOf = (days: AnalyticsReport['series']): Totals => {
  const t = days.reduce((a, d) => ({ visitors: a.visitors + d.visitors, contacts: a.contacts + d.contacts, likes: a.likes + d.likes }), { visitors: 0, contacts: 0, likes: 0 });
  return { ...t, contactRate: t.visitors > 0 ? t.contacts / t.visitors : 0 };
};

/**
 * Everything the seller's Analysis view needs. Figures are visitor-days (distinct visitor id and UTC day), since the visitor id changes every day;
 * windows are the last N UTC days, today included, like the admin engagement report. There are no purchases or revenue anywhere.
 * Events and likes are the seller's whatever the listing's status now (a listing archived last week still earned last week's visits);
 * the per-listing table and the coverage start look at non-draft listings only.
 */
export async function sellerAnalytics({ sellerId, period, now = new Date() }: { sellerId: string; period?: unknown; now?: Date }): Promise<AnalyticsReport> {
  const db = getDb();
  const today = now.toISOString().slice(0, 10);

  // Coverage: the later of the day the seller's first non-draft listing went public and the day the site started tracking. A product went public at
  // published_at (set when an admin approves it; created_at is only when the draft was made, which can be weeks earlier). Workshops have no publish time.
  const [cov] = await db.select({
    firstListed: sql<string | null>`(select to_char(min(c), 'YYYY-MM-DD') from (
      select min(coalesce(published_at, created_at) at time zone 'UTC') c from products where seller_id = ${sellerId} and status <> 'DRAFT'
      union all select min(created_at at time zone 'UTC') from workshops where host_id = ${sellerId} and status <> 'DRAFT') f)`,
    trackingStart: sql<string | null>`(select to_char(min(d), 'YYYY-MM-DD') from (select min(day) d from product_events union all select min(day) from workshop_events) t)`,
  }).from(sql`(select 1) one`);
  const coverageStart = coverageStartOf(cov.firstListed?.slice(0, 10) ?? null, cov.trackingStart?.slice(0, 10) ?? null);
  const periods = periodStatuses(coverageStart, today);
  const chosen = periodFrom(period, periods);
  const base = { sellerId, today, coverageStart, ageDays: ageDays(coverageStart, today), periods };
  if (!chosen) return { ...base, period: null, current: null, previous: null, series: [], channels: [], best: null, listings: [] };

  const status = periods.find(p => p.key === chosen)!;
  const n = PERIODS.find(p => p.key === chosen)!.days;
  const curFrom = addDays(today, -(n - 1));
  const prevFrom = addDays(today, -(2 * n - 1));
  const seriesFrom = status.showChange ? prevFrom : curFrom;

  // The seller's event rows from both tables, one row per (type, visitor, day, listing).
  const events = (from: string) => sql`(
    select 'product' as kind, e.product_id as listing_id, e.type, e.actor, e.day from product_events e join products p on p.id = e.product_id
      where p.seller_id = ${sellerId} and e.day >= ${from}::date and e.day <= ${today}::date
    union all
    select 'workshop', e.workshop_id, e.type, e.actor, e.day from workshop_events e join workshops w on w.id = e.workshop_id
      where w.host_id = ${sellerId} and e.day >= ${from}::date and e.day <= ${today}::date
  )`;
  // One row per type, visitor and day across all the seller's listings: a visitor who looked at two products on one day is one.
  const visitorDays = (from: string) => sql`(select distinct type, actor, day from ${events(from)} x) v`;
  const isContact = sql`type like 'contact\\_%'`;

  // Series: events per day, then likes per day (a different table), merged here. Totals are sums of the series because a visitor-day sits on one day.
  const evDays = await db.select({
    day: sql<string>`to_char(day, 'YYYY-MM-DD')`,
    visitors: sql<number>`count(distinct actor) filter (where type = 'view')`.mapWith(Number),
    contacts: sql<number>`count(distinct actor) filter (where ${isContact})`.mapWith(Number),
  }).from(visitorDays(seriesFrom)).groupBy(sql`day`);
  const likeDays = await db.select({
    day: sql<string>`to_char((l.created_at at time zone 'UTC')::date, 'YYYY-MM-DD')`,
    likes: sql<number>`count(*)`.mapWith(Number),
  }).from(sql`product_likes l join products p on p.id = l.product_id`)
    .where(sql`p.seller_id = ${sellerId} and (l.created_at at time zone 'UTC')::date >= ${seriesFrom}::date and (l.created_at at time zone 'UTC')::date <= ${today}::date`)
    .groupBy(sql`(l.created_at at time zone 'UTC')::date`);
  const ev = new Map(evDays.map(r => [r.day, r])); const lk = new Map(likeDays.map(r => [r.day, r.likes]));
  const series: AnalyticsReport['series'] = [];
  for (let d = seriesFrom; d <= today; d = addDays(d, 1)) series.push({ day: d, visitors: ev.get(d)?.visitors ?? 0, contacts: ev.get(d)?.contacts ?? 0, likes: lk.get(d) ?? 0 });
  const current = totalsOf(series.filter(d => d.day >= curFrom));
  const previous = status.showChange ? totalsOf(series.filter(d => d.day < curFrom)) : null;

  // Channels: visitor-days per contact method in the current period.
  const chRows = await db.select({ type: sql<string>`type`, clicks: sql<number>`count(*)`.mapWith(Number) })
    .from(visitorDays(curFrom)).where(isContact).groupBy(sql`type`);
  const known = new Set<string>(CONTACT_METHODS);
  const channels = chRows.map(r => ({ method: r.type.slice('contact_'.length) as ContactMethod, clicks: r.clicks })).filter(c => known.has(c.method) && c.clicks > 0)
    .sort((a, b) => b.clicks - a.clicks || CONTACT_METHODS.indexOf(a.method) - CONTACT_METHODS.indexOf(b.method));

  // Listings: every non-draft product and workshop, with its figures for the last `days` days (and the days before when asked).
  const listingStats = async (days: number, withPrev: boolean): Promise<ListingStat[]> => {
    const from = addDays(today, -(days - 1));
    const pFrom = addDays(today, -(2 * days - 1));
    const rows = await db.select({
      id: sql<string>`l.id`, kind: sql<'product' | 'workshop'>`l.kind`, name: sql<string>`l.name`,
      visitors: sql<number>`count(e.type) filter (where e.type = 'view' and e.day >= ${from}::date)`.mapWith(Number),
      visitorsPrev: withPrev ? sql<number>`count(e.type) filter (where e.type = 'view' and e.day >= ${pFrom}::date and e.day < ${from}::date)`.mapWith(Number) : sql<null>`null`,
      contacts: sql<number>`count(distinct e.actor || '|' || e.day::text) filter (where e.type like 'contact\\_%' and e.day >= ${from}::date)`.mapWith(Number),
      likes: sql<number | null>`case when l.kind = 'product' then (select count(*) from product_likes k where k.product_id = l.id
        and (k.created_at at time zone 'UTC')::date >= ${from}::date and (k.created_at at time zone 'UTC')::date <= ${today}::date) end`.mapWith(v => (v === null ? null : Number(v))),
      avgSeconds: sql<number | null>`case when l.kind = 'product' then (select round(avg(d.seconds)) from product_dwell d where d.product_id = l.id
        and d.day >= ${from}::date and d.day <= ${today}::date) end`.mapWith(v => (v === null ? null : Number(v))),
    }).from(sql`(
        select 'product' as kind, id, name from products where seller_id = ${sellerId} and status <> 'DRAFT'
        union all select 'workshop', id, title from workshops where host_id = ${sellerId} and status <> 'DRAFT'
      ) l left join ${events(withPrev ? pFrom : from)} e on e.kind = l.kind and e.listing_id = l.id`)
      .groupBy(sql`l.kind, l.id, l.name`);
    return rows.map(r => ({ id: r.id, kind: r.kind, name: r.name, visitors: r.visitors, visitorsPrev: withPrev ? Number(r.visitorsPrev) : null, contacts: r.contacts, likes: r.likes, avgSeconds: r.avgSeconds }));
  };
  const byActivity = (a: ListingStat, b: ListingStat) => b.contacts - a.contacts || b.visitors - a.visitors || a.name.localeCompare(b.name);

  const listings = (await listingStats(n, status.showChange)).sort(byActivity);
  // Best: the last 7 days whatever the period. Products first; a workshop only when no product had any activity.
  const recent = (await listingStats(BEST_DAYS, false)).filter(l => l.contacts + l.visitors > 0).sort(byActivity);
  const top = recent.find(l => l.kind === 'product') ?? recent[0];

  return { ...base, period: chosen, current, previous, series, channels, best: top ? { ...top, windowDays: 7 } : null, listings };
}
