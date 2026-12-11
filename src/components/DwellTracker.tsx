'use client';
import { useEffect } from 'react';
import { sendDwell } from '@/lib/track';

/**
 * Counts the seconds this product page is open and visible and reports them when the visitor leaves or hides the tab.
 * A hidden tab does not count; coming back starts a new stretch. Renders nothing.
 */
export function DwellTracker({ productId }: { productId: string }) {
  useEffect(() => {
    let since: number | null = document.visibilityState === 'visible' ? Date.now() : null;
    let total = 0;
    const stop = () => { if (since !== null) { total += Date.now() - since; since = null; } };
    const flush = () => {
      stop();
      const seconds = Math.round(total / 1000);
      total = 0;
      if (seconds >= 1) sendDwell(productId, seconds);
    };
    const onVisibility = () => { if (document.visibilityState === 'hidden') flush(); else since = Date.now(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
      flush(); // client-side navigation away unmounts the page without a pagehide
    };
  }, [productId]);
  return null;
}
