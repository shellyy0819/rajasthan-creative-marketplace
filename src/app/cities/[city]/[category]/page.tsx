import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { CategoryPagination } from '@/components/CategoryPagination';
import { JsonLd } from '@/components/JsonLd';
import { ProductGrid } from '@/components/ProductGrid';
import { SHOP_PAGE_SIZE } from '@/lib/catalog-shared';
import { listProducts } from '@/lib/catalog';
import { loadCategoryEntry } from '@/lib/category-cache';
import { getCityWithListings, RETIRED_CITY_SLUGS, stateSlug } from '@/lib/cities';
import { breadcrumbJsonLd, categoryJsonLd } from '@/lib/jsonld';
import { filtered, pageOf, type SearchParams } from '@/lib/list-page-params';
import { pageMetadata } from '@/lib/meta';
import { placeCategoryMeta } from '@/lib/place-category-seo';
import '../../../categories/categories.css';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ city: string; category: string }>; searchParams: Promise<SearchParams> };

/**
 * One category in one city ("Scented candles & soaps in Mumbai"): the page a search for that has somewhere to land.
 * It exists only while the city has at least one approved product in the category; any other combination is a 404, so there are no empty pages.
 * The whole list is read once per request: the title and description are written from all of it (the "Handmade" claim needs every product), and the page shows one slice.
 */
const loadPlaceCategory = cache(async (citySlug: string, categorySlug: string) => {
  const [found, entry] = await Promise.all([getCityWithListings(citySlug), loadCategoryEntry(categorySlug)]);
  if (!found || !entry) return undefined;
  const products = await listProducts({ city: found.city.slug, category: entry.name });
  return products.length ? { city: found.city, entry, products } : undefined;
});

const pagesOf = (total: number) => Math.max(1, Math.ceil(total / SHOP_PAGE_SIZE));

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ city, category }, sp] = await Promise.all([params, searchParams]);
  const found = await loadPlaceCategory(city, category);
  if (!found) return { title: 'Page not found', robots: { index: false } };
  const { city: c, entry, products } = found;
  const page = pageOf(sp);
  // The page itself will be a 404 (a bad or too-high page number): never index it (the response can still be a 200 while it streams).
  if (page === null || page > pagesOf(products.length)) return { title: 'Page not found', robots: { index: false } };
  const noindex = filtered(sp);
  const base = `/cities/${c.slug}/${entry.slug}`;
  const meta = placeCategoryMeta({ place: c.name, region: c.state, category: entry.name, products });
  return pageMetadata({
    ...meta,
    title: page > 1 && !noindex ? `${meta.title} (page ${page})` : meta.title,
    path: page > 1 && !noindex ? `${base}?page=${page}` : base,
    noindex,
  });
}

export default async function PlaceCategoryPage({ params, searchParams }: Props) {
  const [{ city, category }, sp] = await Promise.all([params, searchParams]);
  const found = await loadPlaceCategory(city, category);
  if (!found) {
    // A city page that was merged into another keeps working: send the visitor on to the page it became, in the same category.
    const merged = Object.hasOwn(RETIRED_CITY_SLUGS, city) ? RETIRED_CITY_SLUGS[city] : undefined;
    if (merged) permanentRedirect(`/cities/${merged}/${category}`);
    notFound();
  }
  const { city: c, entry, products: all } = found;
  const page = pageOf(sp);
  const pages = pagesOf(all.length);
  if (page === null || page > pages) notFound();
  const products = all.slice((page - 1) * SHOP_PAGE_SIZE, page * SHOP_PAGE_SIZE);
  const { title, description } = placeCategoryMeta({ place: c.name, region: c.state, category: entry.name, products: all });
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
      <JsonLd data={categoryJsonLd(title, page > 1 ? `${path}?page=${page}` : path, products)} />
      <Breadcrumbs items={crumbs} />
      <div className="page-head">
        <h1>{title}</h1>
        <p>{description}</p>
        <p className="page-count"><span>{all.length} {all.length === 1 ? 'find' : 'finds'}</span></p>
      </div>
      <section className="section" aria-label={`${entry.name} in ${c.name}`}>
        <ProductGrid products={products} emptyMessage="No products here yet." />
      </section>
      <CategoryPagination base={path} page={page} pages={pages} />
      <nav className="browse-links" aria-label="More to explore">
        <ul>
          <li><Link href={`/cities/${c.slug}`}>All of {c.name}</Link></li>
          <li><Link href={`/categories/${entry.slug}`}>All {entry.name}</Link></li>
        </ul>
      </nav>
    </>
  );
}
