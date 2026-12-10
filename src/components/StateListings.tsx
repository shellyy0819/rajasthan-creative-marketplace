'use client';
import { useState } from 'react';
import { PlaceIcon } from './PlaceIcon';
import { ProductGrid } from './ProductGrid';
import { WorkshopList } from './WorkshopList';
import type { Product, Workshop } from '@/lib/types';

/**
 * A state page's cities as multi-select chips, and the finds and workshops of the chosen cities under them.
 * Every city is chosen when the page opens (so the server-rendered page, and what search engines see, lists them all); a click on a chip hides that city's listings, another click brings them back.
 */
export function StateListings({ stateName, cities, products, workshops, handmade }: {
  stateName: string; cities: { slug: string; name: string }[]; products: Product[]; workshops: Workshop[]; handmade: boolean;
}) {
  const [shown, setShown] = useState<ReadonlySet<string>>(() => new Set(cities.map(c => c.slug)));
  const toggle = (slug: string) => setShown(prev => { const next = new Set(prev); if (!next.delete(slug)) next.add(slug); return next; });
  const ps = products.filter(p => shown.has(p.citySlug));
  const ws = workshops.filter(w => w.citySlug !== null && shown.has(w.citySlug));
  return (
    <>
      <div className="city-chips" role="group" aria-label={`Cities in ${stateName}: choose which to show`}>
        {cities.map(c => (
          <button key={c.slug} type="button" className="city-chip" aria-pressed={shown.has(c.slug)} onClick={() => toggle(c.slug)}>
            <PlaceIcon slug={c.slug} />
            <span>In {c.name}</span>
          </button>
        ))}
      </div>
      <p className="sr-only" role="status">{shown.size === cities.length ? `Showing every city in ${stateName}` : `Showing ${shown.size} of ${cities.length} cities`}</p>
      {ps.length === 0 && ws.length === 0 && <p className="muted city-chips-empty">{shown.size === 0 ? 'Choose a city above to see what is there.' : 'Nothing listed in the chosen cities yet.'}</p>}
      {ps.length > 0 && (
        <section className="section" aria-labelledby="s-shop">
          <div className="section-heading"><h2 id="s-shop">{handmade ? 'Handmade' : 'Products'}</h2><span className="muted">{ps.length} {ps.length === 1 ? 'find' : 'finds'}</span></div>
          <ProductGrid products={ps} emptyMessage="No products here yet." />
        </section>
      )}
      {ws.length > 0 && (
        <section className="workshop-band stacked" aria-labelledby="s-ws">
          <div className="section-heading"><h2 id="s-ws">Workshops</h2><span className="muted">{ws.length} {ws.length === 1 ? 'workshop' : 'workshops'}</span></div>
          <WorkshopList workshops={ws} emptyMessage="No workshops here yet." />
        </section>
      )}
    </>
  );
}
