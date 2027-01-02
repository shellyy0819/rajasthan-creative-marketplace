'use client';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { PeriodKey, PeriodStatus } from '@/lib/analytics-coverage';
import './SellerAnalytics.css';

/**
 * The Compare dropdown of the Analysis tab: only the periods the seller has enough history for. Choosing one replaces the URL's ?period= and keeps
 * every other query param (an admin's ?seller=). Renders nothing while no period is offered.
 */
export function AnalyticsPeriodSelect({ periods, value }: { periods: PeriodStatus[]; value: PeriodKey | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const offered = periods.filter(p => p.offered);
  if (offered.length === 0) return null;
  const current = value && offered.some(p => p.key === value) ? value : offered[0].key;

  function choose(next: string) {
    const params = new URLSearchParams(search.toString());
    params.set('period', next);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  return (
    <label className="an-compare">
      <span className="an-lbl">Compare</span>
      <select value={current} onChange={e => choose(e.target.value)}>
        {offered.map(p => <option key={p.key} value={p.key}>{`${p.label}: last ${p.days} days`}</option>)}
      </select>
    </label>
  );
}
