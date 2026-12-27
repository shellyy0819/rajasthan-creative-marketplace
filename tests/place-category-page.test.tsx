import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { eq } from 'drizzle-orm';

vi.hoisted(() => { process.env.NEXTAUTH_SECRET = 'test-secret'; });
vi.mock('next/cache', async orig => ({ ...(await orig<typeof import('next/cache')>()), unstable_cache: (fn: unknown) => fn, revalidatePath: vi.fn() }));
vi.mock('next/link', () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND'); },
  permanentRedirect: (to: string) => { throw new Error(`REDIRECT:${to}`); },
  useRouter: () => ({}), usePathname: () => '/',
}));
vi.mock('@/lib/request-origin', () => ({ requestOrigin: async () => 'https://x.test' }));
vi.mock('@/components/ProductGrid', () => ({ ProductGrid: ({ products }: any) => <ul className="grid">{products.map((p: any) => <li key={p.id}>{p.name}</li>)}</ul> }));
vi.mock('@/components/ReserveButton', () => ({ ReserveButton: () => null }));
vi.mock('@/components/ContactArtistButton', () => ({ ContactArtistButton: () => null }));
vi.mock('@/components/LikeButton', () => ({ LikeButton: () => null }));
vi.mock('@/components/TrackOnMount', () => ({ TrackOnMount: () => null }));
vi.mock('@/components/TrackedLink', () => ({ TrackedLink: () => null }));
vi.mock('@/components/ArtistAvatar', () => ({ ArtistAvatar: () => null }));

import PlaceCategoryPage, { generateMetadata } from '@/app/cities/[city]/[category]/page';
import CityPage from '@/app/cities/[city]/page';
import ProductPage from '@/app/products/[slug]/page';
import sitemap from '@/app/sitemap';
import { createProduct } from '@/lib/admin';
import { createCategory } from '@/lib/categories';
import { listProducts } from '@/lib/catalog';
import { productSlug } from '@/lib/catalog-shared';
import { products as productsT, sourcingTypes } from '@/db/schema';
import { getTestDb, makeSeller, resetTestDb } from './helpers/testdb';
import { cityRef } from './helpers/cities';
import { admin } from './helpers/actors';

let sellerId: string;
const add = (name: string, category: string, city = 'Jaipur', status = 'APPROVED') =>
  createProduct({ name, category, cityRef: cityRef(city), pricePaise: 45000, description: 'A hand-poured candle.', stock: 1, status, sellerId }, admin);
const props = (city: string, category: string) => ({ params: Promise.resolve({ city, category }) });
const html = async (city: string, category: string) => renderToStaticMarkup(await PlaceCategoryPage(props(city, category)));
const setType = async (productId: string, name: string) => {
  const db = await getTestDb();
  const [t] = await db.select().from(sourcingTypes).where(eq(sourcingTypes.name, name));
  await db.update(productsT).set({ sourcingTypeId: t.id }).where(eq(productsT.id, productId));
};
const jsonLd = (h: string) => [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(m => JSON.parse(m[1].replace(/\\u003c/g, '<')));

beforeEach(async () => {
  await resetTestDb();
  sellerId = (await makeSeller('a@x.co', 'Studio A')).id;
  for (const name of ['Brass Work', 'Glass Art']) await createCategory({ name }, 'a@x.co');
  await add('Lotus Diya', 'Brass Work'); await add('Bell Set', 'Brass Work'); await add('Udaipur Lamp', 'Brass Work', 'Udaipur');
});

describe('a category in a city', () => {
  it('shows the heading, the description, only that city\'s products of that category, and the trail Home > State > City > Category', async () => {
    const h = await html('jaipur', 'brass-work');
    expect(h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)![1]).toBe('Handmade Brass Work in Jaipur');
    expect(h).toContain('Lotus Diya'); expect(h).toContain('Bell Set');
    expect(h).not.toContain('Udaipur Lamp');
    expect(h).toMatch(/Shop 2 handmade products in Brass Work from independent makers in Jaipur, Rajasthan, including Lotus Diya\./);
    expect(h).toMatch(/aria-label="Breadcrumb"[\s\S]*href="\/"[^>]*>Home[\s\S]*href="\/states\/rajasthan"[^>]*>Rajasthan[\s\S]*href="\/cities\/jaipur"[^>]*>Jaipur[\s\S]*aria-current="page">Brass Work/);
    expect(h).toContain('href="/categories/brass-work"');
  });
  it('is its own canonical address and indexable, with a title and description written from what it lists', async () => {
    const m = await generateMetadata(props('jaipur', 'brass-work'));
    expect(m.alternates?.canonical).toBe('/cities/jaipur/brass-work');
    expect(m.robots).toBeUndefined();
    expect(String(m.title)).toBe('Handmade Brass Work in Jaipur');
    expect(m.description).toMatch(/^Shop 2 handmade products in Brass Work from independent makers in Jaipur, Rajasthan/);
  });
  it('says "Handmade" only while every product shown counts as handmade', async () => {
    const [first] = await listProducts({ city: 'jaipur', category: 'Brass Work' });
    await setType(first.id, 'Curated');
    expect(String((await generateMetadata(props('jaipur', 'brass-work'))).title)).toBe('Brass Work in Jaipur');
    expect(await html('jaipur', 'brass-work')).not.toMatch(/Handmade Brass Work/);
  });
  it('lists the products and the breadcrumb as structured data', async () => {
    const ld = jsonLd(await html('jaipur', 'brass-work'));
    expect(ld.find(d => d['@type'] === 'BreadcrumbList').itemListElement.map((i: any) => i.name)).toEqual(['Home', 'Rajasthan', 'Jaipur', 'Brass Work']);
    expect(ld.find(d => d['@type'] === 'CollectionPage').mainEntity.itemListElement.map((i: any) => i.name)).toEqual(['Lotus Diya', 'Bell Set']);
  });
  it('404s, and is not indexed, for a city or category that does not exist and for a pair with no approved product', async () => {
    for (const [city, category] of [['atlantis', 'brass-work'], ['jaipur', 'nope'], ['jaipur', 'glass-art'], ['udaipur', 'glass-art']]) {
      await expect(html(city, category)).rejects.toThrow('NOT_FOUND');
      expect((await generateMetadata(props(city, category))).robots).toEqual({ index: false });
    }
    await add('Draft Vase', 'Glass Art', 'Jaipur', 'DRAFT');
    await expect(html('jaipur', 'glass-art')).rejects.toThrow('NOT_FOUND');      // only a draft
  });
  it('sends a city address that was merged into another to the same category there', async () => {
    await expect(html('mumbai-maharashtra', 'brass-work')).rejects.toThrow('REDIRECT:/cities/mumbai/brass-work');
  });
});

describe('links to it', () => {
  it('the city page links to each category the city has, with the count', async () => {
    const h = renderToStaticMarkup(await CityPage({ params: Promise.resolve({ city: 'jaipur' }) }));
    expect(h).toMatch(/<a href="\/cities\/jaipur\/brass-work">Brass Work<\/a> <span class="muted">\(2\)<\/span>/);
    expect(h).not.toContain('/cities/jaipur/glass-art');
  });
  it('the product page links to more of its category in its city', async () => {
    const [p] = await listProducts({ city: 'jaipur', category: 'Brass Work' });
    const h = renderToStaticMarkup(await ProductPage({ params: Promise.resolve({ slug: productSlug(p) }) }));
    expect(h).toMatch(/<a href="\/cities\/jaipur\/brass-work">More Brass Work in Jaipur<\/a>/);
  });
  it('the sitemap lists each city and category pair that has a product, once', async () => {
    const urls = (await sitemap()).map(e => e.url);
    expect(urls.filter(u => u === 'https://x.test/cities/jaipur/brass-work')).toHaveLength(1);
    expect(urls).toContain('https://x.test/cities/udaipur/brass-work');
    expect(urls).not.toContain('https://x.test/cities/jaipur/glass-art');       // no product there
    const entry = (await sitemap()).find(e => e.url === 'https://x.test/cities/jaipur/brass-work');
    expect(entry?.lastModified).toBeInstanceOf(Date);
  });
});
