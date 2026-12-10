// @vitest-environment jsdom
import fs from 'node:fs';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ga = vi.hoisted(() => ({ gaEvent: vi.fn() }));
vi.mock('@/lib/analytics', () => ga);
vi.mock('next/link', () => ({ default: ({ href, children, onClick, ...r }: any) => <a href={href} onClick={e => { e.preventDefault(); onClick?.(e); }} {...r}>{children}</a> }));

import { PlaceLink } from '@/components/PlaceLink';
import { PlaceViewTracker } from '@/components/PlaceViewTracker';
import { gaPlaceClick, gaViewPlace } from '@/lib/ga-events';

beforeEach(() => ga.gaEvent.mockClear());
afterEach(cleanup);

describe('GA4 place events', () => {
  it('view_place says which city and which state: a city carries its state, a state carries none', () => {
    gaViewPlace({ type: 'city', slug: 'mumbai', name: 'Mumbai', stateSlug: 'maharashtra' });
    gaViewPlace({ type: 'state', slug: 'maharashtra', name: 'Maharashtra' });
    expect(ga.gaEvent.mock.calls).toEqual([
      ['view_place', { place_type: 'city', place_slug: 'mumbai', place_name: 'Mumbai', place_state: 'maharashtra' }],
      ['view_place', { place_type: 'state', place_slug: 'maharashtra', place_name: 'Maharashtra' }],
    ]);
  });
  it('place_click adds where the link sat', () => {
    gaPlaceClick({ type: 'city', slug: 'jaipur', name: 'Jaipur', stateSlug: 'rajasthan' }, 'state_page');
    expect(ga.gaEvent).toHaveBeenCalledWith('place_click', { place_type: 'city', place_slug: 'jaipur', place_name: 'Jaipur', place_state: 'rajasthan', source: 'state_page' });
  });
  it('sends nothing private: only the place and where it was clicked', () => {
    gaPlaceClick({ type: 'state', slug: 'kerala', name: 'Kerala' }, 'home');
    expect(Object.keys(ga.gaEvent.mock.calls[0][1]).sort()).toEqual(['place_name', 'place_slug', 'place_type', 'source']);
  });
});

describe('PlaceViewTracker', () => {
  it('fires view_place once per page view, even when React re-renders', () => {
    const { rerender } = render(<PlaceViewTracker type="city" slug="mumbai" name="Mumbai" stateSlug="maharashtra" />);
    rerender(<PlaceViewTracker type="city" slug="mumbai" name="Mumbai" stateSlug="maharashtra" />);
    expect(ga.gaEvent.mock.calls).toEqual([['view_place', { place_type: 'city', place_slug: 'mumbai', place_name: 'Mumbai', place_state: 'maharashtra' }]]);
  });
  it('fires again for another place (client navigation to another city)', () => {
    const { rerender } = render(<PlaceViewTracker type="city" slug="mumbai" name="Mumbai" stateSlug="maharashtra" />);
    rerender(<PlaceViewTracker type="city" slug="pune" name="Pune" stateSlug="maharashtra" />);
    expect(ga.gaEvent).toHaveBeenCalledTimes(2);
  });
  it('renders nothing', () => {
    const { container } = render(<PlaceViewTracker type="state" slug="kerala" name="Kerala" />);
    expect(container.innerHTML).toBe('');
  });
});

describe('PlaceLink tracking', () => {
  it('a city pill sends place_click with its state and where it sat, and still links to its page', () => {
    render(<PlaceLink href="/cities/mumbai" lead="Finds & workshops" name="Mumbai" slug="mumbai" type="city" stateSlug="maharashtra" source="home" />);
    fireEvent.click(screen.getByRole('link'));
    expect(ga.gaEvent).toHaveBeenCalledWith('place_click', { place_type: 'city', place_slug: 'mumbai', place_name: 'Mumbai', place_state: 'maharashtra', source: 'home' });
    expect(screen.getByRole('link').getAttribute('href')).toBe('/cities/mumbai');
  });
  it('a state heading sends place_click for the state', () => {
    render(<PlaceLink href="/states/maharashtra" lead="Finds & workshops" name="Maharashtra" slug="maharashtra" type="state" source="home" bare />);
    fireEvent.click(screen.getByRole('link'));
    expect(ga.gaEvent).toHaveBeenCalledWith('place_click', { place_type: 'state', place_slug: 'maharashtra', place_name: 'Maharashtra', source: 'home' });
  });
  it('a middle-click (open in a new tab) counts too, a right-click does not', () => {
    render(<PlaceLink href="/cities/pune" lead="Finds & workshops" name="Pune" slug="pune" type="city" stateSlug="maharashtra" source="state_page" />);
    fireEvent(screen.getByRole('link'), new MouseEvent('auxclick', { bubbles: true, button: 2 }));
    expect(ga.gaEvent).not.toHaveBeenCalled();
    fireEvent(screen.getByRole('link'), new MouseEvent('auxclick', { bubbles: true, button: 1 }));
    expect(ga.gaEvent).toHaveBeenCalledTimes(1);
    expect(ga.gaEvent.mock.calls[0][1]).toMatchObject({ place_slug: 'pune', source: 'state_page' });
  });
});

describe('where the events are wired (source contract)', () => {
  const read = (p: string) => fs.readFileSync(p, 'utf8');
  it('the city page and the state page each tell GA4 they were shown', () => {
    expect(read('src/app/cities/[city]/page.tsx')).toMatch(/<PlaceViewTracker type="city" slug=\{c\.slug\} name=\{city\} stateSlug=\{c\.state \? stateSlug\(c\.state\) : undefined\} \/>/);
    expect(read('src/app/states/[state]/page.tsx')).toContain('<PlaceViewTracker type="state" slug={s.slug} name={s.name} />');
  });
  it('the home page pills say they are from home, with their state; the state page cities say state_page', () => {
    const home = read('src/app/page.tsx');
    expect(home).toContain('type="city" stateSlug={stateSlug} source="home"');
    expect(home).toContain('type="state" source="home" bare');
    expect(home).toContain('pills(g.cities, g.slug)');
    expect(read('src/app/states/[state]/page.tsx')).toContain('type="city" stateSlug={s.slug} source="state_page"');
  });
});
