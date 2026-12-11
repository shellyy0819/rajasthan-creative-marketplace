'use client';
import { useEffect } from 'react';
import { sendViewing } from '@/lib/track';
import { HEARTBEAT_MS } from '@/lib/viewers-shared';

/** While this product page is open and visible, tells the server so every 15 seconds ("N viewing now" on the cards). A hidden tab stops beating. Renders nothing. */
export function ViewingHeartbeat({ productId }: { productId: string }) {
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const stop = () => { if (timer !== undefined) { clearInterval(timer); timer = undefined; } };
    const start = () => { if (timer === undefined) { sendViewing(productId); timer = setInterval(() => sendViewing(productId), HEARTBEAT_MS); } };
    const sync = () => (document.visibilityState === 'visible' ? start() : stop());
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => { document.removeEventListener('visibilitychange', sync); stop(); };
  }, [productId]);
  return null;
}
