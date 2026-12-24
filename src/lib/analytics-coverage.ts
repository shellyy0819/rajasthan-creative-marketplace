// Which analytics periods a seller can see yet. Pure: dates are ISO YYYY-MM-DD strings compared as UTC midnights.

export type PeriodKey = 'week' | 'month' | 'quarter' | 'year';

export const PERIODS: readonly { key: PeriodKey; days: number; label: string }[] = [
  { key: 'week', days: 7, label: 'Weekly' },
  { key: 'month', days: 30, label: 'Monthly' },
  { key: 'quarter', days: 90, label: 'Quarterly' },
  { key: 'year', days: 365, label: 'Yearly' },
];

export type PeriodStatus = {
  key: PeriodKey; days: number; label: string;
  offered: boolean;
  showChange: boolean;
  unlocksOn?: string;
  changeFrom?: string;
};

const DAY_MS = 86_400_000;
const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const addDays = (iso: string, n: number) => new Date(utc(iso) + n * DAY_MS).toISOString().slice(0, 10);

export function ageDays(coverageStart: string | null, today: string): number {
  if (!coverageStart) return 0;
  return Math.max(0, Math.round((utc(today) - utc(coverageStart)) / DAY_MS));
}

export function coverageStartOf(firstListed: string | null, trackingStart: string | null): string | null {
  if (!firstListed || !trackingStart) return null;
  return firstListed > trackingStart ? firstListed : trackingStart;
}

export function periodStatuses(coverageStart: string | null, today: string): PeriodStatus[] {
  const age = ageDays(coverageStart, today);
  return PERIODS.map(p => {
    const offered = coverageStart !== null && age >= p.days;
    const showChange = coverageStart !== null && age >= 2 * p.days;
    const s: PeriodStatus = { ...p, offered, showChange };
    if (coverageStart) {
      if (!offered) s.unlocksOn = addDays(coverageStart, p.days);
      else if (!showChange) s.changeFrom = addDays(coverageStart, 2 * p.days);
    }
    return s;
  });
}

export function periodFrom(v: unknown, statuses: PeriodStatus[]): PeriodKey | null {
  const raw = Array.isArray(v) ? v[0] : v;
  const hit = statuses.find(s => s.offered && s.key === raw);
  return (hit ?? statuses.find(s => s.offered))?.key ?? null;
}
