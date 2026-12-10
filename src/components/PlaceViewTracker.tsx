'use client';
import { useEffect, useRef } from 'react';
import { gaViewPlace, type GaPlace } from '@/lib/ga-events';

/** Tells GA4 a city or state page was shown (`view_place`), once per page view. Renders nothing. */
export function PlaceViewTracker({ type, slug, name, stateSlug }: GaPlace) {
  const seen = useRef<string | null>(null);
  useEffect(() => {
    const key = `${type}:${slug}`;
    if (seen.current === key) return; // strict mode runs effects twice
    seen.current = key;
    gaViewPlace({ type, slug, name, stateSlug });
  }, [type, slug, name, stateSlug]);
  return null;
}
