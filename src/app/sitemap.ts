import type { MetadataRoute } from 'next';
import { requestOrigin } from '@/lib/request-origin';
import { listProducts, listWorkshops, productSlug, workshopSlug } from '@/lib/catalog';
import { listActiveCities, listActiveStates, stateSlug } from '@/lib/cities';
import { listCategoryIndex, listCategoryLastModified } from '@/lib/category-pages';
import { latest, listListingModified } from '@/lib/sitemap-dates';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = await requestOrigin();
  const abs = (p: string) => origin + p;
  const [products, workshops, cities, states, cats, catChanged, changed] = await Promise.all([listProducts(), listWorkshops(), listActiveCities(), listActiveStates(), listCategoryIndex(), listCategoryLastModified(), listListingModified()]);
  const lastmod = (d: Date | undefined) => (d ? { lastModified: d } : {});
  // When each page's content last changed: its newest product or workshop. /trending has none (it follows views, not edits) and neither do the info pages.
  const productDates = products.map(p => changed.products.get(p.id));
  const workshopDates = workshops.map(w => changed.workshops.get(w.id));
  const newestProduct = latest(productDates), newestWorkshop = latest(workshopDates);
  const cityDates = new Map<string, (Date | undefined)[]>();
  const noteCity = (slug: string | null, d: Date | undefined) => { if (slug) cityDates.set(slug, [...(cityDates.get(slug) ?? []), d]); };
  products.forEach(p => noteCity(p.citySlug, changed.products.get(p.id)));
  workshops.forEach(w => noteCity(w.citySlug, changed.workshops.get(w.id)));
  const cityChanged = new Map([...cityDates].map(([slug, dates]) => [slug, latest(dates)]));
  // A city and a category together ("Scented candles & soaps in Mumbai"): one page for each pair that has an approved product, dated by its newest product.
  const categorySlug = new Map(cats.map(c => [c.name, c.slug]));
  const pairs = new Map<string, (Date | undefined)[]>();
  for (const p of products) {
    const cat = categorySlug.get(p.category);
    if (cat) pairs.set(`${p.citySlug}/${cat}`, [...(pairs.get(`${p.citySlug}/${cat}`) ?? []), changed.products.get(p.id)]);
  }
  return [
    { url: abs('/'), changeFrequency: 'weekly', priority: 1, ...lastmod(latest([newestProduct, newestWorkshop])) },
    // An empty list page is a soft 404 to search engines: list /shop and /workshops only while they have something.
    ...(products.length ? [{ url: abs('/shop'), changeFrequency: 'daily' as const, priority: 0.9, ...lastmod(newestProduct) }] : []),
    ...(workshops.length ? [{ url: abs('/workshops'), changeFrequency: 'daily' as const, priority: 0.9, ...lastmod(newestWorkshop) }] : []),
    ...(cats.length ? [{ url: abs('/categories'), changeFrequency: 'weekly' as const, priority: 0.8, ...lastmod(latest(Object.values(catChanged))) }] : []),
    ...cats.map(c => ({ url: abs(`/categories/${c.slug}`), changeFrequency: 'weekly' as const, priority: 0.7, ...(catChanged[c.slug] ? { lastModified: catChanged[c.slug] } : {}) })),
    { url: abs('/trending'), changeFrequency: 'daily', priority: 0.6 },
    // No /blogs while it has no posts: a page that only says "coming soon" is thin. The pages below have no date worth stating, so they carry none.
    ...['/about', '/contact', '/help'].map(path => ({ url: abs(path), changeFrequency: 'monthly' as const, priority: 0.4 })),
    ...states.map(s => ({ url: abs(`/states/${s.slug}`), changeFrequency: 'weekly' as const, priority: 0.7, ...lastmod(latest(cities.filter(c => c.state && stateSlug(c.state) === s.slug).map(c => cityChanged.get(c.slug)))) })),
    ...cities.map(c => ({ url: abs(`/cities/${c.slug}`), changeFrequency: 'weekly' as const, priority: 0.7, ...lastmod(cityChanged.get(c.slug)) })),
    ...[...pairs].map(([path, dates]) => ({ url: abs(`/cities/${path}`), changeFrequency: 'weekly' as const, priority: 0.7, ...lastmod(latest(dates)) })),
    ...products.map(p => ({ url: abs(`/products/${productSlug(p)}`), changeFrequency: 'weekly' as const, priority: 0.8, ...lastmod(changed.products.get(p.id)) })),
    // One profile per person: makers with products and hosts with a published class or workshop.
    // A profile changed when its newest piece or class did.
    ...[...new Set([...products.map(p => p.sellerSlug), ...workshops.map(w => w.hostSlug)].filter((x): x is string => !!x))].map(slug => ({
      url: abs(`/artists/${slug}`), changeFrequency: 'weekly' as const, priority: 0.6,
      ...lastmod(latest([...products.filter(p => p.sellerSlug === slug).map(p => changed.products.get(p.id)), ...workshops.filter(w => w.hostSlug === slug).map(w => changed.workshops.get(w.id))])),
    })),
    ...workshops.map(w => ({ url: abs(`/workshops/${workshopSlug(w)}`), changeFrequency: 'weekly' as const, priority: 0.8, ...lastmod(changed.workshops.get(w.id)) })),
  ];
}
