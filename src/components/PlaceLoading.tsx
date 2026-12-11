'use client';
import { useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { readPlacePreview } from '@/lib/place-preview';

const subscribe = () => () => {};
const noPreview = () => undefined;

/**
 * Shown the moment a city or state link is clicked, while the page's listings load. When the link came from a page that knows the place (the home page, a state page),
 * the trail and the heading show the real name at once, handed over from that page, so nothing in the header is a loader. A page opened directly has no such hand-over:
 * then the header is placeholders too. The first words of the heading ("Products & workshops", "Workshops"...) depend on what the place lists, so they stay a placeholder either way.
 * The hand-over is read with `useSyncExternalStore`: a click navigates on the client and gets it on the first paint, while a server-rendered visit renders the same placeholders the browser starts with.
 */
export function PlaceLoading({ kind }: { kind: 'city' | 'state' }) {
  const path = usePathname();
  const pv = useSyncExternalStore(subscribe, () => readPlacePreview(path), noPreview);
  const known = pv && pv.kind === kind ? pv : undefined;
  const crumbs = known
    ? [{ name: 'Home', path: '/' }, ...(kind === 'city' && known.state && known.stateSlug ? [{ name: known.state, path: `/states/${known.stateSlug}` }] : []), { name: known.name, path }]
    : [{ name: 'Home', path: '/' }, { name: kind === 'city' ? 'City' : 'State', path: '/' }];
  return (
    <>
      {known ? <Breadcrumbs items={crumbs} /> : <nav className="crumbs" aria-hidden="true"><span className="skeleton skeleton-line short" /></nav>}
      <div className="page-head" aria-busy="true">
        <p className="sr-only" role="status">{known ? `Loading ${known.name}` : `Loading ${kind}`}</p>
        {known
          ? <span className="eyebrow">{[known.name, kind === 'city' ? known.state : undefined, 'India'].filter(Boolean).join(', ').toUpperCase()}</span>
          : <span className="skeleton skeleton-line short" aria-hidden="true" />}
        {known
          ? <h1><span className="skeleton skeleton-inline" aria-hidden="true" /> in {known.name}</h1>
          : <span className="skeleton skeleton-line title" aria-hidden="true" />}
      </div>
      <section className="section" aria-hidden="true">
        <div className="product-grid">
          {[0, 1, 2, 3].map(i => <span key={i} className="skeleton skeleton-card" />)}
        </div>
      </section>
    </>
  );
}
