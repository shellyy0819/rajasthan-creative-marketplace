// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

vi.mock('next/link', () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));
// The footer calls connection() to stay per-request; outside Next there is no request scope.
vi.mock('next/server', async orig => ({ ...(await orig<typeof import('next/server')>()), connection: async () => undefined }));
vi.mock('@/components/ReserveButton', () => ({ ReserveButton: ({ workshop }: any) => <button>reserve {workshop.id}</button> }));
vi.mock('@/components/ContactArtistButton', () => ({ ContactArtistButton: () => <button>add</button> }));
vi.mock('@/components/LikeButton', () => ({ LikeButton: ({ productId, initialCount }: any) => <button data-like={productId}>{`♡ ${initialCount}`}</button> }));
vi.mock('@/components/TrackOnMount', () => ({ TrackOnMount: ({ productId, type }: any) => <i data-track={`${type}:${productId}`} /> }));
vi.mock('@/components/TrackedLink', () => ({ TrackedLink: ({ productId, type, ...r }: any) => <a data-tracked={`${type}:${productId}`} {...r} /> }));
// The sitemap reads the request's host; outside Next there is no request.
vi.mock('@/lib/request-origin', () => ({ requestOrigin: async () => 'http://localhost:3000' }));
const nav = vi.hoisted(() => ({ notFound: vi.fn(() => { throw new Error('NOT_FOUND'); }) }));
vi.mock('next/navigation', () => nav);
// The market trends block asks for the request's cookies and session; outside Next there is no request, so each test says what the digest is (nothing, unless it says otherwise).
const trends = vi.hoisted(() => ({ get: vi.fn(async (): Promise<unknown> => null) }));
vi.mock('@/lib/trend-preview', () => ({ getTrendsForPage: trends.get, TREND_PREVIEW_COOKIE: 'rr_trend_preview' }));
vi.mock('next/cache', async orig => ({ ...(await orig<typeof import('next/cache')>()), unstable_cache: (fn: unknown) => fn })); // no Next cache outside a request: call straight through
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TrendingSection } from '@/components/TrendingSection';
import { HomeShelf } from '@/components/HomeShelf';
import { HomeWorkshops } from '@/components/HomeWorkshops';
import { ProductCard } from '@/components/ProductCard';
import { likeProduct, recordEvent } from '@/lib/engagement';
import { resetTestDb } from './helpers/testdb';

beforeEach(async () => { await resetTestDb(); nav.notFound.mockClear(); trends.get.mockReset(); trends.get.mockResolvedValue(null); });
afterEach(cleanup);

describe('TrendingSection (home page)', () => {
  it('renders nothing at all while nothing is trending', async () => {
    expect(await TrendingSection()).toBeNull();
  });
  it('shows a "Trending now" row with a Show all link once something trends, one card per artist', async () => {
    await recordEvent({ productId: 'p1', type: 'contact', actor: 'h:a' }); await likeProduct('p2', 'v:a');
    render(await TrendingSection());
    expect(screen.getByRole('heading', { name: 'Trending now' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Show all/ }).getAttribute('href')).toBe('/trending');
    expect(document.querySelectorAll('.product-card')).toHaveLength(2);
  });
});

describe('ProductCard', () => {
  it('has a like button with the count, and the card still links to the product', () => {
    const p = { id: 'p1', name: 'Bag', category: 'Pottery', city: 'Jaipur', cityId: 1, citySlug: 'jaipur', pricePaise: 100, seller: 'S', description: 'd', stock: 1, status: 'APPROVED', likeCount: 4, sellerSlug: 's-12345678' };
    render(<ProductCard p={p} />);
    expect(document.querySelector('[data-like="p1"]')!.textContent).toBe('♡ 4');
    expect(screen.getByRole('link', { name: 'Bag' }).getAttribute('href')).toBe('/products/bag-p1');
  });
});

describe('/trending page', () => {
  it('lists trending products with breadcrumbs and an honest empty state', async () => {
    const Page = (await import('@/app/trending/page')).default;
    render(await Page());
    expect(screen.getByText('Nothing is trending yet. Like a product to start the trend.')).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeTruthy();
    cleanup();
    await recordEvent({ productId: 'p1', type: 'contact', actor: 'h:a' });
    render(await Page());
    expect(document.querySelectorAll('.product-card')).toHaveLength(1);
  });
});

describe('/trending page, market trends block', () => {
  const digest = (o: Record<string, unknown> = {}) => ({
    items: [
      { id: 'a', kind: 'craft', title: 'Block prints', why: 'People want block prints.', tags: [], origin: 'web', sources: [{ title: 'Source A' }], show: true, count: 2, href: '/shop?q=block' },
      { id: 'b', kind: 'workshop', title: 'Block printing', why: 'Beginners want a class.', tags: [], origin: 'web', sources: [{ title: 'Source B' }], show: true, count: 0, href: '/workshops' },
    ],
    sourceLine: 'Gathered from Google News, then picked by our team.', updatedOn: new Date('2026-11-24T10:00:00Z'), previewing: false, ...o,
  });
  const text = (el: Element) => el.textContent ?? '';

  it('with a published digest shows the block above the product grid, and the grid gets a picks heading from the site name', async () => {
    const { SITE } = await import('@/lib/site');
    const Page = (await import('@/app/trending/page')).default;
    await recordEvent({ productId: 'p1', type: 'contact', actor: 'h:a' });
    trends.get.mockResolvedValue(digest());
    render(await Page());
    const block = document.querySelector('.trends-block')!;
    const grid = document.querySelector('.product-grid')!;
    expect(block).toBeTruthy();
    expect(block.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: `${SITE.name} picks` })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: /^Trending / })).toBeTruthy();       // the existing title stays
    expect(document.querySelectorAll('.product-card')).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 2, name: 'Crafts to look at' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Workshops on the rise' })).toBeTruthy();
    // order of the page: head, the block, the product grid
    const order = Array.from(document.querySelectorAll('.page-head, .trends-block, .product-grid'));
    expect(order.map(e => e.className.split(' ')[0])).toEqual(['page-head', 'trends-block', 'product-grid']);
  });
  it('with no digest the page is as before: no block, no picks heading', async () => {
    const Page = (await import('@/app/trending/page')).default;
    render(await Page());
    expect(document.querySelector('.trends-block')).toBeNull();
    expect(screen.queryByText(/ picks$/)).toBeNull();
    expect(document.querySelectorAll('.page-head h1')).toHaveLength(1);
  });
  it('shows the preview pill only while an admin previews', async () => {
    const Page = (await import('@/app/trending/page')).default;
    trends.get.mockResolvedValue(digest());
    render(await Page());
    expect(screen.queryByText('Previewing market trends, not public yet')).toBeNull();
    cleanup();
    trends.get.mockResolvedValue(digest({ previewing: true }));
    render(await Page());
    expect(screen.getByText('Previewing market trends, not public yet')).toBeTruthy();
  });
  it('a failure of the optional block is logged and the page renders exactly as it would without it', async () => {
    const Page = (await import('@/app/trending/page')).default;
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      render(await Page());
      const before = text(document.body);
      cleanup();
      trends.get.mockRejectedValue(new Error('boom'));
      render(await Page());
      expect(log).toHaveBeenCalled();
      expect(document.querySelector('.trends-block')).toBeNull();
      expect(screen.queryByText(/ picks$/)).toBeNull();
      expect(text(document.body)).toBe(before);
    } finally { log.mockRestore(); }
  });
});

describe('/artists/[slug] page', () => {
  it('shows the artist, their published products and counts an artist visit only when ?from is one of their products', async () => {
    const { listProducts } = await import('@/lib/catalog');
    const slug = (await listProducts()).find(p => p.id === 'p1')!.sellerSlug!;
    const Page = (await import('@/app/artists/[slug]/page')).default;
    render(await Page({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({ from: 'p1' }) }));
    expect(screen.getByRole('heading', { level: 1, name: 'Shauk and Stuff' })).toBeTruthy();
    expect(document.querySelectorAll('a.ah-card')).toHaveLength(1);        // the hero shows the piece; no repeated grid for 3 or fewer
    expect(document.querySelector('[data-track="artist:p1"]')).toBeTruthy();
    cleanup();
    render(await Page({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({ from: 'p3' }) }));   // another artist's product: no credit
    expect(document.querySelector('[data-track]')).toBeNull();
    cleanup();
    render(await Page({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({ from: '<script>' }) }));
    expect(document.querySelector('[data-track]')).toBeNull();
  });
  it('is a 404 for unknown artists', async () => {
    const Page = (await import('@/app/artists/[slug]/page')).default;
    await expect(Page({ params: Promise.resolve({ slug: 'nobody-00000000' }), searchParams: Promise.resolve({}) })).rejects.toThrow('NOT_FOUND');
  });
});

describe('city listings come from active cities', () => {
  // Jaipur's only product/workshop rows become ARCHIVED, so Jaipur is no longer an active city.
  const archiveJaipur = async () => {
    const { inArray } = await import('drizzle-orm');
    const { getDb } = await import('@/db/client');
    const { products, workshops } = await import('@/db/schema');
    await getDb().update(products).set({ status: 'ARCHIVED' }).where(inArray(products.id, ['p3', 'p4']));
    await getDb().update(workshops).set({ status: 'ARCHIVED' }).where(inArray(workshops.id, ['w2']));
  };
  const cityPage = async (city: string) => (await import('@/app/cities/[city]/page')).default({ params: Promise.resolve({ city }) });

  it('the city page renders an active city with its products and workshops', async () => {
    render(await cityPage('udaipur'));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Handmade products & workshops in Udaipur');
    expect(screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent)).toEqual(['Handmade', 'Workshops']);
    expect(document.querySelectorAll('.product-card')).toHaveLength(2);
  });
  it('the city page for a city with only archived products calls notFound', async () => {
    await archiveJaipur();
    await expect(cityPage('jaipur')).rejects.toThrow('NOT_FOUND');
    expect(nav.notFound).toHaveBeenCalled();
  });
  it('a city whose only workshop has ended still has its page: workshops only, marked as ended, kept out of search', async () => {
    const { inArray } = await import('drizzle-orm');
    const { getDb } = await import('@/db/client');
    const { products, workshops } = await import('@/db/schema');
    await getDb().update(products).set({ status: 'ARCHIVED' }).where(inArray(products.id, ['p3', 'p4']));
    await getDb().update(workshops).set({ startsAt: new Date('2020-01-01T10:00:00Z'), endsOn: null }).where(inArray(workshops.id, ['w2']));
    render(await cityPage('jaipur'));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Workshops in Jaipur');
    expect(screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent)).toEqual(['Workshops']);
    expect(document.querySelectorAll('.product-card')).toHaveLength(0);
    expect(document.querySelectorAll('.workshop-card.is-ended').length).toBeGreaterThan(0);
    const { generateMetadata } = await import('@/app/cities/[city]/page');
    expect((await generateMetadata({ params: Promise.resolve({ city: 'jaipur' }) })).robots).toEqual({ index: false, follow: true });
    expect((await generateMetadata({ params: Promise.resolve({ city: 'udaipur' }) })).robots).toBeUndefined();
  });
  it('the city page for an unknown slug, or a city with nothing at all, calls notFound', async () => {
    await expect(cityPage('atlantis')).rejects.toThrow('NOT_FOUND');
    const { getDb } = await import('@/db/client');
    const { upsertCity } = await import('@/lib/cities');
    await upsertCity(getDb(), { osmType: 'N', osmId: 99, name: 'Kota', state: 'Rajasthan', lat: 25.2, lng: 75.8 });
    await expect(cityPage('kota')).rejects.toThrow('NOT_FOUND');
  });
  it('the city page has no static params list any more (any active city works)', async () => {
    const mod = await import('@/app/cities/[city]/page');
    expect(mod).not.toHaveProperty('generateStaticParams');
    expect(mod).not.toHaveProperty('dynamicParams');
    expect(mod.dynamic).toBe('force-dynamic');
  });
  it('city page metadata names the city, and an inactive city is noindex', async () => {
    const { generateMetadata } = await import('@/app/cities/[city]/page');
    expect((await generateMetadata({ params: Promise.resolve({ city: 'jodhpur' }) })).description).toContain('Jodhpur');
    await archiveJaipur();
    expect((await generateMetadata({ params: Promise.resolve({ city: 'jaipur' }) })).robots).toEqual({ index: false });
  });
  it('sitemap lists only active cities', async () => {
    const sitemap = (await import('@/app/sitemap')).default;
    const cityUrls = async () => (await sitemap()).map(e => e.url).filter(u => u.includes('/cities/')).map(u => u.replace(/^.*\/cities\//, ''));
    expect(await cityUrls()).toEqual(['jaipur', 'jodhpur', 'udaipur']);
    await archiveJaipur();
    expect(await cityUrls()).toEqual(['jodhpur', 'udaipur']);
  });
  // SKIPPED on purpose: Footer.tsx has the Cities column commented out (the owner's choice in PR #7). Remove the skip when it comes back.
  it.skip('the footer links every active city and drops one whose last listing is archived', async () => {
    const { Footer } = await import('@/components/Footer');
    render(await Footer());
    const links = () => Array.from(screen.getByRole('navigation', { name: 'Cities' }).querySelectorAll('a')).map(a => [a.textContent, a.getAttribute('href')]);
    expect(links()).toEqual([['Jaipur', '/cities/jaipur'], ['Jodhpur', '/cities/jodhpur'], ['Udaipur', '/cities/udaipur']]);
    cleanup();
    await archiveJaipur();
    render(await Footer());
    expect(links().map(l => l[0])).toEqual(['Jodhpur', 'Udaipur']);
  });
  const renderHome = async () => {
    const Home = (await import('@/app/page')).default;
    // The page tree holds the async TrendingSection, HomeShelf and HomeWorkshops (streamed behind skeletons); jsdom cannot render async components.
    const drop = (node: any): any => Array.isArray(node) ? node.map(drop)
      : !React.isValidElement(node) ? node
      : [TrendingSection, HomeShelf, HomeWorkshops].includes(node.type as never) ? null
      : (node.props as any)?.children === undefined ? node : React.cloneElement(node, { children: drop((node.props as any).children) } as any);
    // The sections below the hero are one async component (HomeSections) inside a Suspense: find it in the tree and call it, as the server would.
    const find = (node: any, name: string): any => Array.isArray(node) ? node.map(n => find(n, name)).find(Boolean)
      : !React.isValidElement(node) ? undefined
      : (node.type as { name?: string }).name === name ? node : find((node.props as any)?.children, name);
    const sections = find(await Home(), 'HomeSections');
    expect(sections, 'HomeSections in the home page tree').toBeTruthy();
    render(<QueryClientProvider client={new QueryClient()}>{drop(await (sections.type as (p: unknown) => Promise<unknown>)(sections.props))}</QueryClientProvider>);
  };
  const groupsOf = () => Array.from(screen.getByRole('navigation', { name: 'Explore by state and city' }).querySelectorAll('.place-group')).map(g => ({
    title: g.querySelector('.place-group-title a')?.getAttribute('href') ?? null,
    pills: Array.from(g.querySelectorAll('.link-row a')).map(a => a.getAttribute('href')),
  }));
  it('the home page lists active cities only, each under its state', async () => {
    await archiveJaipur();
    await renderHome();
    expect(groupsOf()).toEqual([{ title: '/states/rajasthan', pills: ['/cities/jodhpur', '/cities/udaipur'] }]); // Jodhpur and Udaipur are both in Rajasthan; archived Jaipur is gone
  });
  it('a state is a heading that links its page and reads just its name; each city is a pill that reads "In <city>", with the whole phrase clipped in the text', async () => {
    await archiveJaipur();
    await renderHome();
    const group = screen.getByRole('navigation', { name: 'Explore by state and city' }).querySelector('.place-group')!;
    const title = group.querySelector('.place-group-title a')!;
    expect(title.textContent).toMatch(/finds & workshops in Rajasthan$/i); // "Handmade finds" or plain "Finds", by what the catalogue holds
    expect(title.querySelector('.lr-lead')!.textContent).toMatch(/finds & workshops in $/i);
    expect(group.querySelector('.place-group-title')!.tagName).toBe('H3');
    const pill = group.querySelector('.link-row a')!;
    expect(pill.textContent).toMatch(/finds & workshops in Jodhpur$/i);
    expect(pill.querySelector('.lr-lead')!.textContent).toMatch(/finds & workshops $/i);
    expect(pill.querySelector('.lr-in')!.textContent).toBe('in');
    expect(pill.querySelector('svg.place-ic')).toBeTruthy(); // the city's own picture
    expect(title.querySelector('svg.place-ic')).toBeTruthy(); // and the state's
  });
  it('cities with no state page of their own sit in a card with a heading: "Union territories" when each has a state value, "Other places" when one has none', async () => {
    const { eq } = await import('drizzle-orm');
    const { getDb } = await import('@/db/client');
    const { cities } = await import('@/db/schema');
    const headings = () => Array.from(screen.getByRole('navigation', { name: 'Explore by state and city' }).querySelectorAll('.place-group-title')).map(h => h.textContent);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 2 * 60_000 }); // the home page keeps its city list in memory for a minute: run past it
    await getDb().update(cities).set({ state: 'Jodhpur' }).where(eq(cities.slug, 'jodhpur')); // a state named like the city: Chandigarh in Chandigarh
    await renderHome();
    expect(headings().at(-1)).toBe('Union territories');
    cleanup();
    vi.setSystemTime(Date.now() + 2 * 60_000);
    await getDb().update(cities).set({ state: null }).where(eq(cities.slug, 'jodhpur'));
    await renderHome();
    expect(headings().at(-1)).toBe('Other places');
    vi.useRealTimers();
    expect(screen.getByRole('navigation', { name: 'Explore by state and city' }).querySelector('.place-group:last-child .place-group-title a')).toBeNull(); // no page to link
  });
  it('shop and workshops pages pass the active cities to the filter and no longer name the three launch cities', async () => {
    const Shop = await import('@/app/shop/page');
    render(<QueryClientProvider client={new QueryClient()}>{await Shop.default({ searchParams: Promise.resolve({}) })}</QueryClientProvider>);
    expect(Array.from((screen.getByLabelText('Filter by city') as HTMLSelectElement).options).map(o => o.textContent)).toEqual(['All Cities', 'Jaipur', 'Jodhpur', 'Udaipur']);
    const shopMeta = await Shop.generateMetadata({ searchParams: Promise.resolve({}) });
    expect(String(shopMeta.description)).not.toMatch(/Udaipur|Jaipur|Jodhpur/);
    expect(document.querySelector('.page-head')!.textContent).not.toMatch(/Udaipur|Jaipur|Jodhpur/);
    cleanup();
    await archiveJaipur();
    const Ws = await import('@/app/workshops/page');
    render(<QueryClientProvider client={new QueryClient()}>{await Ws.default({ searchParams: Promise.resolve({}) })}</QueryClientProvider>);
    expect(Array.from((screen.getByLabelText('Filter by city') as HTMLSelectElement).options).map(o => o.textContent)).toEqual(['All Cities', 'Jodhpur', 'Udaipur']);
    expect(String((await Ws.generateMetadata({ searchParams: Promise.resolve({}) })).description)).not.toMatch(/Udaipur|Jaipur|Jodhpur/);
  });
});

import fs from 'node:fs';
describe('product page wiring (source contract)', () => {
  const src = fs.readFileSync('src/app/products/[slug]/page.tsx', 'utf8');
  const card = fs.readFileSync('src/components/MakerCard.tsx', 'utf8');
  it('records a view and shows the like button; contact lives in MakerCard', () => {
    expect(src).toContain('<TrackOnMount productId={p.id} type="view" />');
    expect(src).toContain('<LikeButton');
    expect(src).toContain('<MakerCard product={p} productUrl={abs(`/products/${productSlug(p)}`)} />');
  });
  it('MakerCard links to the artist page with the product id and sends every contact link through TrackedLink', () => {
    expect(card).toContain('/artists/${p.sellerSlug}?from=${p.id}');
    expect(card).toContain('<TrackedLink');
    expect(card).not.toMatch(/<a /);
  });
});
