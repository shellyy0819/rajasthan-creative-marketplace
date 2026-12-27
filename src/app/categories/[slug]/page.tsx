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
import { pageMetadata } from '@/lib/meta';
import '../categories.css';

export const dynamic = 'force-dynamic';
type SP = Record<string, string | string[] | undefined>;
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<SP> };

/** The page number: absent means 1; only a plain positive whole number is accepted (anything else is null, which becomes a 404). */
function pageOf(sp: SP): number | null {
  const v = Array.isArray(sp.page) ? sp.page[0] : sp.page;
  if (v === undefined) return 1;
  return /^[1-9]\d{0,5}$/.test(v) ? Number(v) : null;
}
/** Parameters that only say where a visitor came from. They do not change the list, so they must not make the page `noindex`. */
const TRACKING = /^(utm_[a-z0-9_]+|fbclid|gclid|gbraid|wbraid|msclkid|igshid|igsh|mc_cid|mc_eid|_ga|_gl)$/i;
/** Any other parameter besides `page` (city, sort, source, search) makes this a filtered view, which search engines should not index. */
const filtered = (sp: SP) => Object.keys(sp).some(k => k !== 'page' && !TRACKING.test(k));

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
        <h1>{entry.name}</h1>
        <p>{categoryIntro(entry, w.products, facts)}</p>
        {share && <div className="share-slot">{share}</div>}
      </div>
      <section className="section" aria-label={`${entry.name} products`}>
        <CategoryListTracker slug={entry.slug} page={page}><ProductGrid products={list.products} /></CategoryListTracker>
      </section>
      <CategoryPagination base={base} page={page} pages={list.pages} />
      <BrowseLinks title={`${entry.name} by city`} links={facts.cities.map(c => ({ href: `/cities/${c.slug}/${entry.slug}`, label: c.name, count: c.count }))} />
    </>
  );
}
