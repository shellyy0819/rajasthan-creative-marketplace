// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

vi.mock('next/link', () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));
vi.mock('next/server', async orig => ({ ...(await orig<typeof import('next/server')>()), connection: async () => undefined }));
vi.mock('@/components/ReserveButton', () => ({ ReserveButton: ({ workshop }: any) => <button>reserve {workshop.id}</button> }));
vi.mock('@/components/ContactArtistButton', () => ({ ContactArtistButton: () => <button>add</button> }));
vi.mock('@/components/LikeButton', () => ({ LikeButton: () => null }));
vi.mock('next/cache', async orig => ({ ...(await orig<typeof import('next/cache')>()), unstable_cache: (fn: unknown) => fn }));
const theme = vi.hoisted(() => ({ preset: 'christmas' }));
vi.mock('@/lib/themes/render', () => ({ getRenderTheme: async () => ({ preset: theme.preset }) }));

import TrendingPage, { generateMetadata } from '@/app/trending/page';
import { createWorkshop, updateProduct } from '@/lib/admin';
import { listProducts } from '@/lib/catalog';
import { saveChristmasFindIds } from '@/lib/christmas-finds';
import { recordEvent, recordWorkshopEvent } from '@/lib/engagement';
import { admin } from './helpers/actors';
import { cityRef } from './helpers/cities';
import { resetTestDb } from './helpers/testdb';

beforeEach(async () => { await resetTestDb(); theme.preset = 'christmas'; });
afterEach(cleanup);
/** Two published products from different cities, and one more, in a known order. */
const picks = async () => {
  const all = await listProducts();
  const a = all[0], b = all.find(p => p.city !== a.city)!;
  return { a, b, c: all.find(p => p.id !== a.id && p.id !== b.id)! };
};
const title = async () => String((await generateMetadata()).title);
const ldNames = (c: HTMLElement) => [...c.querySelectorAll('script[type="application/ld+json"]')].flatMap(s => (JSON.parse(s.textContent ?? '{}').itemListElement ?? []).map((i: { name: string }) => i.name));

describe('/trending with Christmas Finds', () => {
  it('names the picks\' cities in the SEO title, keeps /trending as the canonical address, and describes Christmas gifts', async () => {
    const { a, b } = await picks();
    await saveChristmasFindIds([b.id, a.id], 'a@x.co');
    const m = await generateMetadata();
    expect(m.title).toBe(`Christmas gifts India online | Buy in ${b.city} & ${a.city}`);
    expect(m.alternates?.canonical).toBe('/trending');
    expect(String(m.description)).toContain('Christmas gifts');
    expect(String(m.description)).toContain(b.city);
  });

  it('shows Christmas Finds as the heading with every pick, in the admin\'s order, and Christmas gifts in the lead', async () => {
    const { a, b, c } = await picks();
    await saveChristmasFindIds([c.id, a.id, b.id], 'a@x.co');
    const { container } = render(await TrendingPage());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Christmas Finds');
    expect(screen.getByText('PICKED FOR CHRISTMAS')).toBeTruthy();
    const links = [...container.querySelectorAll('.product-card a[href^="/products/"]')].map(x => x.getAttribute('href')!);
    expect([...new Set(links)].map(h => [c, a, b].findIndex(p => h.includes(p.id)))).toEqual([0, 1, 2]);
    expect(container.textContent).toContain('Christmas gifts');
  });

  it('calls the breadcrumb Christmas Finds, in the page and in its structured data', async () => {
    const { a } = await picks();
    await saveChristmasFindIds([a.id], 'a@x.co');
    const { container } = render(await TrendingPage());
    expect(ldNames(container)).toEqual(['Home', 'Christmas Finds']);
    expect(container.querySelector('nav[aria-label="Breadcrumb"], .breadcrumbs')?.textContent ?? container.textContent).toContain('Christmas Finds');
  });

  it('leaves the Trending workshops section as it was', async () => {
    const { a } = await picks();
    await saveChristmasFindIds([a.id], 'a@x.co');
    const w = await createWorkshop({ title: 'Block Print', type: 'FREE', cityRef: cityRef('Jodhpur'), venue: 'Studio 9', date: '2099-12-01', time: '16:30', seats: 20, host: 'Marwar Lac', description: 'Learn lac craft.', status: 'APPROVED' });
    await recordWorkshopEvent({ workshopId: w.id, type: 'contact', actor: 'h:a' });
    const { container } = render(await TrendingPage());
    expect(screen.getByRole('heading', { name: 'Trending workshops' })).toBeTruthy();
    expect(container.querySelectorAll('section#workshops .workshop-card')).toHaveLength(1);
  });

  it.each([['the Christmas theme with no picks', 'christmas', false], ['another theme with picks', 'everyday', true]])('is the usual Trending page for %s', async (_n, preset, withPicks) => {
    theme.preset = preset;
    const { a } = await picks();
    if (withPicks) await saveChristmasFindIds([a.id], 'a@x.co');
    await recordEvent({ productId: 'p1', type: 'contact', actor: 'h:a' });
    expect(await title()).toMatch(/^Trending /);
    const { container } = render(await TrendingPage());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^Trending /);
    expect(container.textContent).not.toContain('PICKED FOR CHRISTMAS');
    expect(ldNames(container)).toEqual(['Home', 'Trending']);
  });

  it('a pick that is no longer published is left out; with none left it is the usual page', async () => {
    const { a } = await picks();
    await saveChristmasFindIds([a.id], 'a@x.co');
    await updateProduct(a.id, { status: 'ARCHIVED' }, admin);
    expect(await title()).toMatch(/^Trending /);
  });
});
