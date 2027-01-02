import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { BrowseLinks } from '@/components/BrowseLinks';
import { JsonLd } from '@/components/JsonLd';
import { ProductGrid } from '@/components/ProductGrid';
import { WorkshopList } from '@/components/WorkshopList';
import { listProducts, listWorkshops } from '@/lib/catalog';
import { listCategoryIndex } from '@/lib/category-pages';
import { getCityWithListings, RETIRED_CITY_SLUGS, stateSlug } from '@/lib/cities';
import { isHandmade } from '@/lib/handmade';
import { breadcrumbJsonLd, placeJsonLd } from '@/lib/jsonld';
import { pageMetadata } from '@/lib/meta';
import { placeMeta } from '@/lib/place-seo';
import { PlaceViewTracker } from '@/components/PlaceViewTracker';
import { PlaceCounts, SectionTitle } from '@/components/PlaceCounts';
import { isCurrent } from '@/lib/workshop-listing';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ city: string }> };

/** A city has a page while it has any APPROVED product or workshop (ended ones too, so the link from an ended workshop still works); any other slug is a 404. */
const findCity = (slug: string) => getCityWithListings(slug);

/** The city and what it lists, read once per request: the title and description are written from the same lists the page shows. */
const loadCity = cache(async (slug: string) => {
  const found = await findCity(slug);
  if (!found) return undefined;
  // Filter by slug: two cities can share a name (Udaipur, Rajasthan vs Udaipur, Tripura).
  const [products, workshops] = await Promise.all([listProducts({ city: found.city.slug }), listWorkshops({ city: found.city.slug, includeEnded: true })]);
  return { ...found, products, workshops };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await loadCity((await params).city);
  if (!found) return { title: 'City not found', robots: { index: false } };
  const { city: c, active, products, workshops } = found;
  return pageMetadata({
    ...placeMeta({ place: c.name, region: c.state, products, workshops }),
    path: `/cities/${c.slug}`,
    noindex: !active, // only past workshops left here: the page works for people who follow a link, but is not offered to search engines
  });
}

export default async function CityPage({ params }: Props) {
  const slug = (await params).city;
  const found = await loadCity(slug);
  if (!found) {
    const merged = Object.hasOwn(RETIRED_CITY_SLUGS, slug) ? RETIRED_CITY_SLUGS[slug] : undefined;
    if (merged) permanentRedirect(`/cities/${merged}`);
    notFound();
  }
  const { city: c, products, workshops } = found;
  const city = c.name;
  // The categories this city has products in, each linking to its own page ("Scented candles & soaps in Mumbai").
  const slugOf = new Map((await listCategoryIndex()).map(e => [e.name, e.slug]));
  const perCategory = new Map<string, number>();
  for (const p of products) perCategory.set(p.category, (perCategory.get(p.category) ?? 0) + 1);
  const categoryLinks = [...perCategory].filter(([name]) => slugOf.has(name)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, count]) => ({ href: `/cities/${c.slug}/${slugOf.get(name)}`, label: name, count }));
  // "Handmade" is claimed only when every product shown counts as handmade (same rule as the artist page).
  const allHandmade = products.length > 0 && products.every(isHandmade);
  // The state is a step in the trail only while its page exists (it has an active city), so a crumb never leads to "not found".
  const crumbs = [{ name: 'Home', path: '/' }, ...(c.state && found.active ? [{ name: c.state, path: `/states/${stateSlug(c.state)}` }] : []), { name: city, path: `/cities/${c.slug}` }];
  // A city with only workshops (or only products) shows just that section and says so in its heading.
  const noun = products.length === 0 && workshops.length > 0 ? 'Workshops' : workshops.length === 0 && products.length > 0 ? (allHandmade ? 'Handmade products' : 'Products') : `${allHandmade ? 'Handmade products' : 'Products'} & workshops`;
  // With both lists on the page each keeps a heading to tell them apart; with one, the title and the count under it already say what it is.
  const both = products.length > 0 && workshops.length > 0;
  return (
    <>
      <PlaceViewTracker type="city" slug={c.slug} name={city} stateSlug={c.state ? stateSlug(c.state) : undefined} />
      <JsonLd data={breadcrumbJsonLd(crumbs)} />
      <JsonLd data={placeJsonLd(`${noun} in ${city}`, `/cities/${c.slug}`, { workshops: workshops.filter(w => isCurrent(w)), products })} />
      <Breadcrumbs items={crumbs} />
      <div className="page-head">
        <h1>{noun} in {city}</h1>
        <PlaceCounts finds={products.length} workshops={workshops.length} shopId="c-shop" workshopsId="c-ws" />
      </div>
      {(products.length > 0 || workshops.length === 0) && (
        <section className="section" aria-labelledby="c-shop">
          <SectionTitle id="c-shop" both={both}>{allHandmade ? 'Handmade' : 'Products'}</SectionTitle>
          <ProductGrid products={products} emptyMessage="No products here yet." />
        </section>
      )}
      {workshops.length > 0 && (
        <section className="workshop-band stacked" aria-labelledby="c-ws">
          <SectionTitle id="c-ws" both={both}>Workshops</SectionTitle>
          <WorkshopList workshops={workshops} emptyMessage="No workshops here yet." />
        </section>
      )}
      <BrowseLinks title={`Browse ${city} by category`} links={categoryLinks} />
    </>
  );
}
