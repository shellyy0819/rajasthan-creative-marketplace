// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Product, Workshop } from '@/lib/types';

vi.mock('next/link', () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));
vi.mock('@/components/ProductGrid', () => ({ ProductGrid: ({ products }: any) => <ul data-testid="products">{products.map((p: any) => <li key={p.id}>{p.name}</li>)}</ul> }));
vi.mock('@/components/WorkshopList', () => ({ WorkshopList: ({ workshops }: any) => <ul data-testid="workshops">{workshops.map((w: any) => <li key={w.id}>{w.title}</li>)}</ul> }));

import { StateListings } from '@/components/StateListings';
import { PlaceLoading } from '@/components/PlaceLoading';

afterEach(cleanup);
const cities = [{ slug: 'jaipur', name: 'Jaipur' }, { slug: 'udaipur', name: 'Udaipur' }];
const products = [{ id: 'p1', name: 'Jaipur bowl', citySlug: 'jaipur' }, { id: 'p2', name: 'Udaipur lamp', citySlug: 'udaipur' }] as unknown as Product[];
const workshops = [{ id: 'w1', title: 'Jaipur printing', citySlug: 'jaipur' }, { id: 'w2', title: 'Udaipur pottery', citySlug: 'udaipur' }] as unknown as Workshop[];
const ui = <StateListings stateName="Rajasthan" cities={cities} products={products} workshops={workshops} handmade={false} />;
const names = (id: string) => Array.from(screen.getByTestId(id).querySelectorAll('li')).map(li => li.textContent);

describe('a state page\'s city chips', () => {
  it('every city is chosen when the page opens, so the server page lists everything', () => {
    const html = renderToStaticMarkup(ui);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(2);
    expect(html).toContain('Jaipur bowl');
    expect(html).toContain('Udaipur pottery');
  });
  it('a click hides that city\'s finds and workshops, and another click brings them back', () => {
    render(ui);
    fireEvent.click(screen.getByRole('button', { name: 'In Jaipur' }));
    expect(screen.getByRole('button', { name: 'In Jaipur' }).getAttribute('aria-pressed')).toBe('false');
    expect(names('products')).toEqual(['Udaipur lamp']);
    expect(names('workshops')).toEqual(['Udaipur pottery']);
    expect(screen.getByText('1 find')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'In Jaipur' }));
    expect(names('products')).toEqual(['Jaipur bowl', 'Udaipur lamp']);
    expect(names('workshops')).toEqual(['Jaipur printing', 'Udaipur pottery']);
  });
  it('with every chip off the lists go and a hint says to choose a city', () => {
    render(ui);
    fireEvent.click(screen.getByRole('button', { name: 'In Jaipur' }));
    fireEvent.click(screen.getByRole('button', { name: 'In Udaipur' }));
    expect(screen.queryByTestId('products')).toBeNull();
    expect(screen.queryByTestId('workshops')).toBeNull();
    expect(screen.getByText('Choose a city above to see what is there.')).toBeTruthy();
  });
});

describe('the city and state pages show a loading shell at once', () => {
  it('has a loading file for each, rendering the shared shell', async () => {
    const fs = await import('node:fs');
    for (const f of ['src/app/cities/[city]/loading.tsx', 'src/app/states/[state]/loading.tsx']) expect(fs.readFileSync(f, 'utf8')).toContain('PlaceLoading');
    const html = renderToStaticMarkup(<PlaceLoading kind="city" />);
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('skeleton');
  });
});
