// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Product, Workshop } from '@/lib/types';

const nav = vi.hoisted(() => ({ path: '/states/west-bengal' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.path }));
vi.mock('next/link', () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));
vi.mock('@/components/ProductGrid', () => ({ ProductGrid: ({ products }: any) => <ul data-testid="products">{products.map((p: any) => <li key={p.id}>{p.name}</li>)}</ul> }));
vi.mock('@/components/WorkshopList', () => ({ WorkshopList: ({ workshops }: any) => <ul data-testid="workshops">{workshops.map((w: any) => <li key={w.id}>{w.title}</li>)}</ul> }));

import { StateListings } from '@/components/StateListings';
import { PlaceLoading } from '@/components/PlaceLoading';
import { rememberPlacePreview } from '@/lib/place-preview';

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
  });
  it('opened directly there is nothing to hand over: the trail and heading are placeholders', () => {
    nav.path = '/states/direct-visit';
    const { container } = render(<PlaceLoading kind="state" />);
    expect(container.querySelector('.page-head h1')).toBeNull();
    expect(container.querySelectorAll('.skeleton').length).toBeGreaterThan(3);
    expect(container.querySelector('.crumbs')!.getAttribute('aria-hidden')).toBe('true');
  });
  it('opened from a link that knows the state, the trail and heading show its name at once, with no placeholder in the header', () => {
    nav.path = '/states/west-bengal';
    rememberPlacePreview('/states/west-bengal', { kind: 'state', name: 'West Bengal' });
    const { container } = render(<PlaceLoading kind="state" />);
    expect(container.querySelector('.crumbs')!.textContent).toBe('HomeWest Bengal');
    expect(container.querySelector('.crumbs a')!.getAttribute('href')).toBe('/');
    expect(container.querySelector('.eyebrow')!.textContent).toBe('WEST BENGAL, INDIA');
    expect(container.querySelector('h1')!.textContent).toBe(' in West Bengal'); // only the first words, which depend on what the state lists, are a placeholder
    expect(container.querySelector('.page-head .skeleton-line')).toBeNull();
  });
  it('a city carries its state into the trail and the eyebrow, as the real page writes them', () => {
    nav.path = '/cities/kolkata';
    rememberPlacePreview('/cities/kolkata', { kind: 'city', name: 'Kolkata', state: 'West Bengal', stateSlug: 'west-bengal' });
    const { container } = render(<PlaceLoading kind="city" />);
    expect(Array.from(container.querySelectorAll('.crumbs li')).map(li => li.textContent)).toEqual(['Home', 'West Bengal', 'Kolkata']);
    expect(container.querySelectorAll('.crumbs a')[1].getAttribute('href')).toBe('/states/west-bengal');
    expect(container.querySelector('.eyebrow')!.textContent).toBe('KOLKATA, WEST BENGAL, INDIA');
  });
  it('a preview left for a city is not used on a state page', () => {
    nav.path = '/states/kolkata';
    rememberPlacePreview('/states/kolkata', { kind: 'city', name: 'Kolkata' });
    const { container } = render(<PlaceLoading kind="state" />);
    expect(container.querySelector('h1')).toBeNull();
  });
});

describe('a place link hands what it knows to the loading frame', () => {
  it('clicking a pill with a preview remembers it under the page it opens', async () => {
    const { PlaceLink } = await import('@/components/PlaceLink');
    const { readPlacePreview } = await import('@/lib/place-preview');
    render(<PlaceLink href="/cities/pune" lead="Finds" name="Pune" slug="pune" type="city" source="home" preview={{ kind: 'city', name: 'Pune', state: 'Maharashtra', stateSlug: 'maharashtra' }} />);
    fireEvent.click(screen.getByRole('link'));
    expect(readPlacePreview('/cities/pune')).toEqual({ kind: 'city', name: 'Pune', state: 'Maharashtra', stateSlug: 'maharashtra' });
  });
});
