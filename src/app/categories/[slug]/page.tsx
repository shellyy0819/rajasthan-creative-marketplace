import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Share } from '@/components/Share';
import { CategoryListTracker } from '@/components/CategoryListTracker';
import { CategoryPagination } from '@/components/CategoryPagination';
import { BrowseLinks } from '@/components/BrowseLinks';
import { JsonLd } from '@/components/JsonLd';
import { ProductGrid } from '@/components/ProductGrid';
import { getCatalogWording } from '@/lib/catalog-wording';
import { SHOP_PAGE_SIZE } from '@/lib/catalog-shared';
import { loadCategoryEntry, loadCategoryFacts, loadCategoryPage } from '@/lib/category-cache';
import { categoryIntro } from '@/lib/category-pages';
import { breadcrumbJsonLd, categoryJsonLd } from '@/lib/jsonld';
import { filtered, pageOf, type SearchParams } from '@/lib/list-page-params';
import { pageMetadata } from '@/lib/meta';
import '../categories.css';

export const dynamic = 'force-dynamic';
type SP = SearchParams;
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<SP> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const entry = await loadCategoryEntry(slug);
  if (!entry) return { title: 'Category not found', robots: { index: false } };
  const page = pageOf(sp);
  // The page itself will be a 404 (a bad or too-high page number): never index it (the response can still be a 200 while it streams).
  if (page === null || page > Math.max(1, Math.ceil(entry.count / SHOP_PAGE_SIZE))) return { title: 'Page not found', robots: { index: false } };
  const [w, facts] = await Promise.all([getCatalogWording(), loadCategoryFacts(entry.name)]);
  const base = `/categories/${slug}`;
  const noindex = filtered(sp);
  return pageMetadata({
    title: `${facts.allHandmade ? 'Handmade ' : ''}${entry.name} online${page > 1 && !noindex ? ` (page ${page})` : ''}`,
    description: categoryIntro(entry, w.products, facts),
    path: page > 1 && !noindex ? `${base}?page=${page}` : base,
    noindex,
  });
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const entry = await loadCategoryEntry(slug);
  const page = pageOf(sp);
  if (!entry || page === null) notFound();
  const [w, list, facts] = await Promise.all([getCatalogWording(), loadCategoryPage(entry, page), loadCategoryFacts(entry.name)]);
  if (!list) notFound();
  const base = `/categories/${entry.slug}`;
  const crumbs = [{ name: 'Home', path: '/' }, { name: 'Categories', path: '/categories' }, { name: entry.name, path: base }];
  const share = await Share({ path: base, title: entry.name, kind: 'category', subtitle: `${entry.count} ${w.products}` });
  return (
    <>
      <JsonLd data={[breadcrumbJsonLd(crumbs), categoryJsonLd(entry.name, base, list.products)]} />
      <Breadcrumbs items={crumbs} />
      <div className="page-head">
        <span className="eyebrow">CATEGORY</span>
        <div className="cat-title-row">
          <h1>{entry.name}</h1>
          {share && <div className="share-slot">{share}</div>}
        </div>
        <p>{categoryIntro(entry, w.products, facts)}</p>
      </div>
      <section className="section" aria-label={`${entry.name} products`}>
        <CategoryListTracker slug={entry.slug} page={page}><ProductGrid products={list.products} /></CategoryListTracker>
      </section>
      <CategoryPagination base={base} page={page} pages={list.pages} />
      <BrowseLinks title={`${entry.name} by city`} links={facts.cities.map(c => ({ href: `/cities/${c.slug}/${entry.slug}`, label: c.name, count: c.count }))} />
    </>
  );
}
