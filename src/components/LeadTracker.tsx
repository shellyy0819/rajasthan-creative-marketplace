'use client';
import { useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { shouldTrack } from '@/lib/analytics';
import { LEAD_TRIGGER_KEY, isLeadPath } from '@/lib/lead-config';

/** Every key of a query string, repeated keys as a list. */
function toParams(sp: URLSearchParams): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const key of new Set(sp.keys())) { const all = sp.getAll(key); out[key] = all.length === 1 ? all[0] : all; }
  return out;
}

/**
 * Sends the query params of a marketing link (?marketing_source=insta&type=friend) to /api/leads, once per link per tab session.
 * On the home page and the product, workshop, city, state, category and trending pages, public host only. Renders nothing and never blocks the page: a failed send is ignored.
 */
export function LeadTracker({ dashboardHost }: { dashboardHost?: string }) {
  const pathname = usePathname();
  const sp = useSearchParams();
  const search = sp.toString();
  useEffect(() => {
    if (!isLeadPath(pathname) || !sp.has(LEAD_TRIGGER_KEY)) return;
    if (!shouldTrack(window.location.host, pathname, dashboardHost)) return;
    const key = `rr:lead:${pathname}?${search}`;
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch { /* storage blocked: the server still dedupes */ }
    fetch('/api/leads', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: pathname, params: toParams(sp) }), keepalive: true }).catch(() => undefined);
  }, [pathname, search, sp, dashboardHost]);
  return null;
}
