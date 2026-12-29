'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { isFairPreviewSearch } from '@/lib/fair-preview';
import { cleanQuery, loadGa, pageView, readConsent, setAnalyticsConsent, shouldTrack, validMeasurementId, writeConsent, type Consent } from '@/lib/analytics';

export const OPEN_SETTINGS_EVENT = 'rr:open-cookie-settings';

/** Cookie banner + Google Analytics 4 with Consent Mode v2. Without a yes, GA gets cookieless pings only; the dashboard is never tracked. */
export function Analytics({ measurementId, dashboardHost }: { measurementId?: string; dashboardHost?: string }) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [consent, setConsent] = useState<Consent | null | 'unknown'>('unknown'); // 'unknown' until localStorage is read (avoids a banner flash)
  const [asking, setAsking] = useState(false);
  const lastSent = useRef<string | null>(null);
  const enabled = validMeasurementId(measurementId);
  const path = pathname + cleanQuery(search); // private params (e.g. the fair player ?code=) never reach Google
  const tracked = typeof window !== 'undefined' && shouldTrack(window.location.host, pathname, dashboardHost) && !isFairPreviewSearch(search); // an admin's /fair preview is never counted and never asked about cookies

  useEffect(() => { if (enabled) { const c = readConsent(); setConsent(c); setAsking(c === null); } }, [enabled]);
  useEffect(() => {
    if (!enabled) return;
    const open = () => setAsking(true);
    window.addEventListener(OPEN_SETTINGS_EVENT, open);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, open);
  }, [enabled]);

  // Load GA for every visitor once their stored choice is known (denied until they accept = cookieless pings),
  // then send one page_view per distinct URL.
  useEffect(() => {
    if (!enabled || consent === 'unknown' || !tracked) return;
    loadGa(measurementId!, consent === 'granted');
    if (lastSent.current === path) return;
    lastSent.current = path;
    pageView(measurementId!, path);
  }, [enabled, consent, tracked, path, measurementId]);
  // Accepting or withdrawing later moves analytics_storage; withdrawing also clears the GA cookies.
  useEffect(() => {
    if (enabled && consent !== 'unknown') setAnalyticsConsent(measurementId!, consent === 'granted');
  }, [enabled, consent, measurementId]);

  if (!enabled || !tracked || !asking) return null;
  const choose = (c: Consent) => {
    writeConsent(c);
    setConsent(c);
    setAsking(false);
  };
  return (
    <div className="cookie-banner" role="region" aria-label="Cookie consent">
      <p>We use Google Analytics to count visitors and see which pages are useful. If you decline, it counts your visit anonymously without cookies. If you accept, it also uses cookies to recognise you when you come back.</p>
      <div className="cookie-actions">
        <button type="button" className="button outline" onClick={() => choose('denied')}>Decline</button>
        <button type="button" className="button primary" onClick={() => choose('granted')}>Accept</button>
      </div>
    </div>
  );
}
