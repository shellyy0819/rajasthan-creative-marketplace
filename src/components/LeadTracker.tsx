'use client';
import { useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { shouldTrack } from '@/lib/analytics';
import { isLeadPath } from '@/lib/lead-config';

/**
 * Sends the tracked query params of a marketing link (e.g. ?marketing_source=insta&type=friend) to /api/leads, once per link per tab session.
 * `keys` is the admin's list (Dashboard > Leads); a visit with none of them sends nothing. The server checks the list again, so it stays the authority.
 * Home page and the product, workshop, city, state, category and trending pages, public host only. Renders nothing; a failed send is ignored.
 */
export function LeadTracker({ keys, dashboardHost }: { keys: readonly string[]; dashboardHost?: string }) {
  const pathname = usePathname();
  const sp = useSearchParams();
  const search = sp.toString();
  const keyList = keys.join('\n');
  useEffect(() => {
    if (!isLeadPath(pathname)) return;
    const params: Record<string, string | string[]> = {};
    for (const key of keyList ? keyList.split('\n') : []) {
      const all = sp.getAll(key);
      if (all.length) params[key] = all.length === 1 ? all[0] : all;
    }
    if (Object.keys(params).length === 0) return;
    if (!shouldTrack(window.location.host, pathname, dashboardHost)) return;
    const mark = `rr:lead:${pathname}?${search}`;
    try { if (sessionStorage.getItem(mark)) return; sessionStorage.setItem(mark, '1'); } catch { /* storage blocked: the server still dedupes */ }
    fetch('/api/leads', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: pathname, params }), keepalive: true }).catch(() => undefined);
  }, [pathname, search, sp, keyList, dashboardHost]);
  return null;
}
