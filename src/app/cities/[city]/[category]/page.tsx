import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { JsonLd } from '@/components/JsonLd';
import { ProductGrid } from '@/components/ProductGrid';
import { PRODUCTS_PAGE_MAX } from '@/lib/catalog-shared';
import { listProducts } from '@/lib/catalog';
import { loadCategoryEntry } from '@/lib/category-cache';
import { getCityWithListings, RETIRED_CITY_SLUGS, stateSlug } from '@/lib/cities';
import { breadcrumbJsonLd, categoryJsonLd } from '@/lib/jsonld';
import { pageMetadata } from '@/lib/meta';
import { placeCategoryMeta } from '@/lib/place-category-seo';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ city: string; category: string }> };

/**
 * One category in one city ("Scented candles & soaps in Mumbai"): the page a search for that has somewhere to land.
 * It exists only while the city has at least one approved product in the category; any other combination is a 404, so there are no empty pages.
 * Read once per request: the title and description are written from the same list the page shows.
 */
const loadPlaceCategory = cache(async (citySlug: string, categorySlug: string) => {
  const [found, entry] = await Promise.all([getCityWithListings(citySlug), loadCategoryEntry(categorySlug)]);
  if (!found || !entry) return undefined;
  const products = await listProducts({ city: found.city.slug, category: entry.name, limit: PRODUCTS_PAGE_MAX });
  return products.length ? { city: found.city, entry, products } : undefined;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city, category } = await params;
  const found = await loadPlaceCategory(city, category);
  if (!found) return { title: 'Page not found', robots: { index: false } };
  const { city: c, entry, products } = found;
  return pageMetadata({
    ...placeCategoryMeta({ place: c.name, region: c.state, category: entry.name, products }),
    path: `/cities/${c.slug}/${entry.slug}`,
  });
}

export default async function PlaceCategoryPage({ params }: Props) {
  const { city, category } = await params;
  const found = await loadPlaceCategory(city, category);
  if (!found) {
    // A city page that was merged into another keeps working: send the visitor on to the page it became, in the same category.
    const merged = Object.hasOwn(RETIRED_CITY_SLUGS, city) ? RETIRED_CITY_SLUGS[city] : undefined;
    if (merged) permanentRedirect(`/cities/${merged}/${category}`);
    notFound();
  }
  const { city: c, entry, products } = found;
  const { title, description } = placeCategoryMeta({ place: c.name, region: c.state, category: entry.name, products });
  const path = `/cities/${c.slug}/${entry.slug}`;
  const crumbs = [
    { name: 'Home', path: '/' },
    ...(c.state ? [{ name: c.state, path: `/states/${stateSlug(c.state)}` }] : []),
    { name: c.name, path: `/cities/${c.slug}` },
    { name: entry.name, path },
  ];
  return (
    <>
      <JsonLd data={breadcrumbJsonLd(crumbs)} />
      <JsonLd data={categoryJsonLd(title, path, products)} />
      <Breadcrumbs items={crumbs} />
      <div className="page-head">
        <h1>{title}</h1>
        <p>{description}</p>
        <p className="page-count"><span>{products.length} {products.length === 1 ? 'find' : 'finds'}</span></p>
      </div>
      <section className="section" aria-label={`${entry.name} in ${c.name}`}>
        <ProductGrid products={products} emptyMessage="No products here yet." />
      </section>
      <nav className="browse-links" aria-label="More to explore">
        <ul>
          <li><Link href={`/cities/${c.slug}`}>All of {c.name}</Link></li>
          <li><Link href={`/categories/${entry.slug}`}>All {entry.name}</Link></li>
        </ul>
      </nav>
    </>
  );
}
