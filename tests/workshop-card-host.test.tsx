import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('next/link', () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));
vi.mock('@/components/StoreProvider', () => ({ useStore: () => ({ openBooking: () => {} }) }));
import fs from 'node:fs';
import { WorkshopCard } from '@/components/WorkshopCard';

const base = { id: 'w1', title: 'Trinket tray painting', host: 'Linking House', venue: 'Santacruz', date: '2099-12-28', time: '15:00', type: 'PAID', pricePaise: 99900, prices: [], images: [], languages: ['Hindi'], level: 'ALL', seats: 12, booked: 2, instagram: null, whatsapp: null, publicPhone: null, website: null, kind: 'workshop', mode: 'in-person' } as const;
const render = (extra: object, over: object = {}) => renderToStaticMarkup(<WorkshopCard w={{ ...base, ...over, ...extra } as never} />);

describe('the start time on a workshop card', () => {
  it('is in am/pm, never 24-hour, and the machine-readable time keeps the 24-hour value', () => {
    const html = render({});
    expect(html).toContain('>3:00 pm</time>');
    expect(html).not.toContain('>15:00<');
    expect(html).toContain('dateTime="2099-12-28T15:00+05:30"');
    expect(render({}, { time: '09:05' })).toContain('>9:05 am</time>');
  });
});

describe('the host line on a workshop card', () => {
  it('links the host name to their profile and shows their photo', () => {
    const html = render({ hostSlug: 'linking-house-142ada70', hostLogo: 'https://cdn.example.com/logo.jpg' });
    expect(html).toContain('href="/artists/linking-house-142ada70"');
    expect(html).toMatch(/<img class="ws-host-avatar" src="https:\/\/cdn\.example\.com\/logo\.jpg"/);
    expect(html).toContain('Linking House');
    expect(html).not.toContain('Host:'); // the title is commented out
  });
  it('shows the placeholder icon when the host has no photo, still linked', () => {
    const html = render({ hostSlug: 'linking-house-142ada70' });
    expect(html).toContain('href="/artists/linking-house-142ada70"');
    expect(html).toMatch(/<svg class="ws-host-avatar"/);
    expect(html).not.toContain('<img class="ws-host-avatar"');
  });
  it('is plain text with the placeholder when the host has no profile page', () => {
    const html = render({});
    expect(html).not.toContain('/artists/');
    expect(html).toMatch(/<svg class="ws-host-avatar"/);
    expect(html).toContain('Linking House');
  });
  it('an online class links the same way, with no Instructor title', () => {
    const html = render({ hostSlug: 'linking-house-142ada70' }, { kind: 'class', mode: 'online', seats: null, schedule: null });
    expect(html).not.toContain('Instructor:');
    expect(html).toContain('href="/artists/linking-house-142ada70"');
  });
  it('on the host\'s own page the host line is left out, for a class and a workshop', () => {
    const cls = renderToStaticMarkup(<WorkshopCard hideHost w={{ ...base, hostSlug: 'linking-house-142ada70', kind: 'class', mode: 'online', seats: null, schedule: null } as never} />);
    expect(cls).not.toContain('Linking House');
    expect(cls).not.toContain('ws-host');
    expect(cls).not.toContain('/artists/');
    const ws = renderToStaticMarkup(<WorkshopCard hideHost w={{ ...base, hostSlug: 'linking-house-142ada70' } as never} />);
    expect(ws).not.toContain('Linking House');
    expect(ws).not.toContain('ws-host');
    expect(ws).toContain('10 seats left'); // the seats still show
  });
  it('the artist page asks for the list without the host line (source contract)', () => {
    expect(fs.readFileSync('src/app/artists/[slug]/page.tsx', 'utf8')).toMatch(/<WorkshopList workshops=\{hosted\} hideHost \/>/);
  });
  it('names the city after the venue, once, as the detail page does', () => {
    const where = (extra: object) => renderToStaticMarkup(<WorkshopCard w={{ ...base, ...extra } as never} />).match(/<p>(.*?) · <time/)![1];
    expect(where({ venue: 'Paalthi Cafe', city: 'Jaipur', cityState: 'Rajasthan' })).toBe('Paalthi Cafe, Jaipur');
    expect(where({ venue: 'Roxanne Cafe, Andheri, Mumbai', city: 'Mumbai' })).toBe('Roxanne Cafe, Andheri, Mumbai'); // the host already wrote the city: not repeated
    expect(where({ venue: 'Paalthi Cafe', city: null })).toBe('Paalthi Cafe');   // no city on record: the venue alone, as before
  });
});
