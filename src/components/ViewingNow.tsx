'use client';
import { useCallback, useSyncExternalStore } from 'react';
import { VIEWERS_HOT_AFTER, VIEWERS_MAX_IDS, VIEWERS_POLL_MS } from '@/lib/viewers-shared';

/**
 * One poller for every card on the page: cards register their product, one request per 20 seconds asks about all of them, and only a hidden tab pauses.
 * The server only names products with more than five visitors, so a card that is not named has no pill.
 */
const counts = new Map<string, number>();
const listeners = new Map<string, Set<() => void>>();
let timer: ReturnType<typeof setInterval> | undefined;
let batch: ReturnType<typeof setTimeout> | undefined;
let onVisible: (() => void) | undefined;

async function poll() {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  const ids = [...listeners.keys()].slice(0, VIEWERS_MAX_IDS);
  if (ids.length === 0) return;
  try {
    const res = await fetch(`/api/viewers?ids=${ids.join(',')}`, { cache: 'no-store' });
    if (!res.ok) return;
    const body = (await res.json()) as { counts?: Record<string, number> };
    for (const id of ids) {
      const n = body.counts?.[id] ?? 0;
      if ((counts.get(id) ?? 0) === n) continue;
      counts.set(id, n);
      listeners.get(id)?.forEach(l => l());
    }
  } catch { /* the pill is a nicety: a failed poll leaves the last numbers */ }
}

function subscribe(id: string, listener: () => void) {
  const first = listeners.size === 0;
  if (!listeners.has(id)) listeners.set(id, new Set());
  listeners.get(id)!.add(listener);
  if (first) {
    timer = setInterval(poll, VIEWERS_POLL_MS);
    onVisible = () => { if (document.visibilityState === 'visible') void poll(); };
    document.addEventListener('visibilitychange', onVisible);
  }
  // Cards mount together: wait a moment so they share one request.
  clearTimeout(batch);
  batch = setTimeout(() => void poll(), 50);
  return () => {
    const set = listeners.get(id);
    set?.delete(listener);
    if (set?.size === 0) { listeners.delete(id); counts.delete(id); }
    if (listeners.size === 0) {
      clearInterval(timer); timer = undefined;
      clearTimeout(batch);
      if (onVisible) document.removeEventListener('visibilitychange', onVisible);
      onVisible = undefined;
    }
  };
}

/** "N viewing now" on a product card while more than five people have that product open. Nothing at all otherwise. */
export function ViewingNow({ productId }: { productId: string }) {
  const sub = useCallback((l: () => void) => subscribe(productId, l), [productId]);
  const n = useSyncExternalStore(sub, () => counts.get(productId) ?? 0, () => 0);
  if (n <= VIEWERS_HOT_AFTER) return null;
  return <span className="pc-viewing" data-testid="viewing-now"><span className="pc-viewing-dot" aria-hidden="true" />{n} viewing now</span>;
}
