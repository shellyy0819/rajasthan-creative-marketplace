import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { PlaceLink } from '@/components/PlaceLink';
import { PlaceViewTracker } from '@/components/PlaceViewTracker';
import { JsonLd } from '@/components/JsonLd';
import { ProductGrid } from '@/components/ProductGrid';
import { WorkshopList } from '@/components/WorkshopList';
import { listProducts, listWorkshops } from '@/lib/catalog';
import { getStateWithCities } from '@/lib/cities';
import { isHandmade } from '@/lib/handmade';
import { breadcrumbJsonLd, placeJsonLd } from '@/lib/jsonld';
import { pageMetadata } from '@/lib/meta';
import { placeMeta } from '@/lib/place-seo';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ state: string }> };

/** A state has a page while one of its cities is active (a product or an upcoming workshop); any other slug is a 404. It lists what its cities list. */
const loadState = cache(async (slug: string) => {
  const found = await getStateWithCities(slug);
  if (!found) return undefined;
  const per = await Promise.all(found.cities.map(async c => ({ products: await listProducts({ city: c.slug }), workshops: await listWorkshops({ city: c.slug }) })));
  const products = per.flatMap(p => p.products);
  const workshops = per.flatMap(p => p.workshops).sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  return { ...found, products, workshops };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const s = await loadState((await params).state);
  if (!s) return { title: 'State not found', robots: { index: false } };
  return pageMetadata({ ...placeMeta({ place: s.name, products: s.products, workshops: s.workshops }), path: `/states/${s.slug}` });
}

export default async function StatePage({ params }: Props) {
  const s = await loadState((await params).state);
  if (!s) notFound();
  const { products, workshops } = s;
  const allHandmade = products.length > 0 && products.every(isHandmade);
  const crumbs = [{ name: 'Home', path: '/' }, { name: s.name, path: `/states/${s.slug}` }];
  const noun = products.length === 0 && workshops.length > 0 ? 'Workshops' : workshops.length === 0 && products.length > 0 ? (allHandmade ? 'Handmade products' : 'Products') : `${allHandmade ? 'Handmade products' : 'Products'} & workshops`;
  return (
    <>
      <PlaceViewTracker type="state" slug={s.slug} name={s.name} />
      <JsonLd data={breadcrumbJsonLd(crumbs)} />
      <JsonLd data={placeJsonLd(`${noun} in ${s.name}`, `/states/${s.slug}`, { workshops, products })} />
      <Breadcrumbs items={crumbs} />
      <div className="page-head">
        <span className="eyebrow">{`${s.name}, India`.toUpperCase()}</span>
        <h1>{noun} in {s.name}</h1>
      </div>
      <nav className="link-row" aria-label={`Cities in ${s.name}`}>
        {s.cities.map(c => <PlaceLink key={c.slug} href={`/cities/${c.slug}`} lead={noun} name={c.name} slug={c.slug} type="city" stateSlug={s.slug} source="state_page" />)}
      </nav>
      {products.length > 0 && (
        <section className="section" aria-labelledby="s-shop">
          <div className="section-heading"><h2 id="s-shop">{allHandmade ? 'Handmade' : 'Products'}</h2><span className="muted">{products.length} {products.length === 1 ? 'find' : 'finds'}</span></div>
          <ProductGrid products={products} emptyMessage="No products here yet." />
        </section>
      )}
      {workshops.length > 0 && (
        <section className="workshop-band stacked" aria-labelledby="s-ws">
          <div className="section-heading"><h2 id="s-ws">Workshops</h2><span className="muted">{workshops.length} {workshops.length === 1 ? 'workshop' : 'workshops'}</span></div>
          <WorkshopList workshops={workshops} emptyMessage="No workshops here yet." />
        </section>
      )}
    </>
  );
}
