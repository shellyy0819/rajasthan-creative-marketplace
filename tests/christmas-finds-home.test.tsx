// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

vi.mock('next/link', () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));
vi.mock('next/server', async orig => ({ ...(await orig<typeof import('next/server')>()), connection: async () => undefined }));
vi.mock('@/components/ContactArtistButton', () => ({ ContactArtistButton: () => <button>add</button> }));
vi.mock('@/components/LikeButton', () => ({ LikeButton: ({ productId }: any) => <button data-like={productId}>like</button> }));
vi.mock('@/components/TrackedLink', () => ({ TrackedLink: ({ productId, type, ...r }: any) => <a data-tracked={`${type}:${productId}`} {...r} /> }));
vi.mock('next/cache', async orig => ({ ...(await orig<typeof import('next/cache')>()), unstable_cache: (fn: unknown) => fn }));
const theme = vi.hoisted(() => ({ preset: 'christmas' }));
vi.mock('@/lib/themes/render', () => ({ getRenderTheme: async () => ({ preset: theme.preset }) }));
import { TrendingSection } from '@/components/TrendingSection';
import { listProducts } from '@/lib/catalog';
import { saveChristmasFindIds } from '@/lib/christmas-finds';
import { likeProduct, recordEvent } from '@/lib/engagement';
import { resetTestDb } from './helpers/testdb';

beforeEach(async () => { await resetTestDb(); theme.preset = 'christmas'; });
afterEach(cleanup);
const cardNames = () => [...document.querySelectorAll('.product-card h3, .product-card h2, .product-card .name')].map(e => e.textContent);
const makeTrend = async () => { await recordEvent({ productId: 'p1', type: 'contact', actor: 'h:a' }); await likeProduct('p2', 'v:a'); };
const pickThree = async () => {
  const all = await listProducts();
  const picks = [all[2], all[0], all[1]];
  await saveChristmasFindIds(picks.map(p => p.id), 'a@x.co');
  return picks;
};

describe('home page: the Trending block as Christmas Finds', () => {
  it('with the Christmas theme and picks, shows Christmas Finds with the picks in order, and not the trending products', async () => {
    await makeTrend();
    const picks = await pickThree();
    render(await TrendingSection());
    expect(screen.getByRole('heading', { name: 'Christmas Finds' })).toBeTruthy();
    expect(screen.getByText('PICKED FOR CHRISTMAS')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Show all/ }).getAttribute('href')).toBe('/trending');
    expect(screen.queryByRole('heading', { name: 'Trending now' })).toBeNull();
    const links = [...document.querySelectorAll('.product-card a[href^="/products/"]')].map(a => a.getAttribute('href'));
    expect(new Set(links).size).toBe(3);
    expect(links[0]).toContain(picks[0].id);
  });

  it('with the Christmas theme and no picks, it is the usual Trending now row', async () => {
    await makeTrend();
    render(await TrendingSection());
    expect(screen.getByRole('heading', { name: 'Trending now' })).toBeTruthy();
    expect(screen.getByText('LOVED THIS WEEK')).toBeTruthy();
    expect(screen.queryByText('PICKED FOR CHRISTMAS')).toBeNull();
  });

  it('with another theme, picks do nothing: the usual Trending now row', async () => {
    await makeTrend(); await pickThree();
    theme.preset = 'everyday';
    render(await TrendingSection());
    expect(screen.getByRole('heading', { name: 'Trending now' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Christmas Finds' })).toBeNull();
  });

  it('with the Christmas theme, no picks and nothing trending, renders nothing', async () => {
    expect(await TrendingSection()).toBeNull();
  });

  it('a pick that is no longer published is left out; with none left it falls back to trending', async () => {
    await makeTrend();
    const [a] = await listProducts();
    await saveChristmasFindIds([a.id], 'a@x.co');
    const { updateProduct } = await import('@/lib/admin');
    const { admin } = await import('./helpers/actors');
    await updateProduct(a.id, { status: 'ARCHIVED' }, admin);
    render(await TrendingSection());
    expect(screen.getByRole('heading', { name: 'Trending now' })).toBeTruthy();
    expect(cardNames().length).toBeGreaterThan(0);
  });
});
