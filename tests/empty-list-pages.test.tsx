import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('next/link', () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));
vi.mock('@/components/LiveCatalog', () => ({ LiveCatalog: ({ kind }: any) => <div data-live-catalog={kind} /> }));
vi.mock('@/components/HostWorkshopButton', () => ({ HostWorkshopButton: ({ defaultOpen, initialPath, label, className }: any) => <button data-host-button data-class={className} data-open={String(!!defaultOpen)} data-initial={String(initialPath)}>{label ?? 'Host a workshop'}</button> }));
vi.mock('@/components/DataVersion', () => ({ DataVersionProvider: ({ children }: any) => <>{children}</> }));
vi.mock('@/lib/data-version', () => ({ getDataVersion: async () => 'v1' }));
vi.mock('@/lib/request-origin', () => ({ requestOrigin: async () => 'https://craftofy.online' }));
vi.mock('@/lib/catalog-wording', async orig => ({ ...(await orig<typeof import('@/lib/catalog-wording')>()), getCatalogWording: async () => ({ adjective: '', products: 'products', finds: 'finds', stats: { products: 0, makers: 0, cities: 0 } }) }));

import WorkshopsPage, { generateMetadata as workshopsMeta } from '@/app/workshops/page';
import { WorkshopsBody } from '@/app/workshops/WorkshopsBody';
import { parseFilters } from '@/lib/filters';
import { listActiveTopics } from '@/lib/topics';
import { wantsHostForm } from '@/lib/host-link';
import ShopPage, { generateMetadata as shopMeta } from '@/app/shop/page';
import sitemap from '@/app/sitemap';
import { resetTestDb } from './helpers/testdb';

const EMPTY = { products: [], workshops: [], orders: [], bookings: [], counters: {} } as never;
const sp = (o: Record<string, string> = {}) => ({ searchParams: Promise.resolve(o) });
/** The page as a visitor ends up seeing it. A link that opens the host form sends the header first and streams the list in after it (see workshops-form-first.test.tsx), so its list is rendered here and joined on. */
const render = async (o: Record<string, string> = {}) => {
  const head = renderToStaticMarkup(await WorkshopsPage(sp(o)));
  if (!wantsHostForm(o)) return head;
  return head + renderToStaticMarkup(await WorkshopsBody({ f: parseFilters(o), sp: o, topics: await listActiveTopics(), formOpen: true }));
};
const urls = async () => (await sitemap()).map(e => e.url);

describe('/workshops with no workshops at all', () => {
  beforeEach(async () => { await resetTestDb(EMPTY); });
  it('is not indexed (it would be a soft 404) but links are still followed', async () => {
    expect((await workshopsMeta(sp())).robots).toEqual({ index: false, follow: true });
  });
  it('shows a hosting block with the Host a workshop button instead of an empty list', async () => {
    const h = (await render());
    expect(h).toContain('data-host-button');
    expect(h).toMatch(/first workshops/i);
    expect(h).toContain('role="img"');                // the café illustration
    expect(h).toContain('>Stay Tuned!<');             // its chalkboard, since no workshop is hosted today
    expect(h).not.toContain('data-live-catalog');
    expect(h).not.toContain('Try a different city or filter');
  });
  it('is left out of the sitemap', async () => {
    expect(await urls()).not.toContain('https://craftofy.online/workshops');
  });
  it('the page\'s first primary button, Host a workshop, is the filled green style, in the header and in the card', async () => {
    const h = (await render());
    expect(h.match(/data-class="button primary"/g)).toHaveLength(2);
  });
  it('a Host a workshop button is also in the page header, for phones where the card is far down', async () => {
    const h = (await render());
    expect(h).toMatch(/<div class="ws-head-cta"><button data-host-button/);
  });
  it('?host=class opens the form on the class path; ?host=1 leaves the choice open; the empty state has just the one Host a workshop button', async () => {
    const cls = (await render({ host: 'class' }));
    expect(cls).toContain('data-open="true" data-initial="class"');
    expect((await render({ host: '1' }))).toContain('data-open="true" data-initial="null"');
    expect(cls).not.toContain('>Teach an online class<');
    expect(cls.match(/<section class="ws-empty"[\s\S]*<\/section>/)![0].match(/data-host-button/g)).toHaveLength(1); // the card has the one button
  });
  it('?type=in-person and ?type=online open the form on that path', async () => {
    expect((await render({ type: 'in-person' }))).toContain('data-open="true" data-initial="event"');
    expect((await render({ type: 'online' }))).toContain('data-open="true" data-initial="class"');
    expect((await workshopsMeta(sp({ type: 'online' }))).robots).toEqual({ index: false, follow: true });
  });
  it('?host=in-person opens the form on the in-person path', async () => {
    expect((await render({ host: 'in-person' }))).toContain('data-open="true" data-initial="event"');
  });
  it('?host=1 opens the host form straight away; without it the form starts closed', async () => {
    expect((await render({ host: '1' }))).toContain('data-open="true"');
    expect((await render())).toContain('data-open="false"');
  });
  it('with a filter it keeps the normal catalogue (and noindex), not the hosting block', async () => {
    const h = (await render({ city: 'jaipur' }));
    expect(h).toContain('data-live-catalog="workshops"');
    expect(h).not.toContain('ws-empty-wrap'); // no hosting card (the phone-only header button is still there)
    expect((await workshopsMeta(sp({ city: 'jaipur' }))).robots).toEqual({ index: false, follow: true });
  });
});

describe('/workshops with workshops', () => {
  beforeEach(async () => { await resetTestDb(); });
  it('?host=1 still opens the host form (the header button opens it) above the catalogue', async () => {
    const withLink = (await render({ host: '1' }));
    expect(withLink).toContain('data-live-catalog="workshops"');
    expect(withLink).toContain('data-open="true"');
  });
  it('the footer links open the one Host button in the header, on the path they ask for, and no second Host button is added under the catalogue', async () => {
    const one = (h: string) => h.match(/data-host-button/g)?.length;
    const inPerson = (await render({ type: 'in-person' }));
    expect(one(inPerson)).toBe(1);
    expect(inPerson).toMatch(/<div class="ws-head-cta"><button data-host-button[^>]*data-open="true" data-initial="event"/);
    const online = (await render({ type: 'online' }));
    expect(one(online)).toBe(1);
    expect(online).toMatch(/<div class="ws-head-cta"><button data-host-button[^>]*data-open="true" data-initial="class"/);
    expect(inPerson).not.toContain('host-more');
  });
  it('without a host link the header button starts closed and is the only one', async () => {
    const h = (await render());
    expect(h.match(/data-host-button/g)).toHaveLength(1);
    expect(h).toContain('data-open="false"');
  });
  it('?host=1 is noindex (a way into the form, not a page) and keeps /workshops as canonical', async () => {
    const m = await workshopsMeta(sp({ host: '1' }));
    expect(m.robots).toEqual({ index: false, follow: true });
    expect(m.alternates?.canonical).toBe('/workshops');
  });
  it('is indexable, in the sitemap, and shows the normal catalogue', async () => {
    expect((await workshopsMeta(sp())).robots).toBeUndefined();
    expect(await urls()).toContain('https://craftofy.online/workshops');
    const h = (await render());
    expect(h).toContain('data-live-catalog="workshops"');
    expect(h).not.toContain('ws-empty-wrap'); // no hosting card (the phone-only header button is still there)
  });
});

describe('/shop with no products at all', () => {
  beforeEach(async () => { await resetTestDb(EMPTY); });
  it('is not indexed and is left out of the sitemap', async () => {
    expect((await shopMeta(sp())).robots).toEqual({ index: false, follow: true });
    expect(await urls()).not.toContain('https://craftofy.online/shop');
  });
});

describe('/shop with products', () => {
  beforeEach(async () => { await resetTestDb(); });
  it('is indexable and in the sitemap; a filter still makes it noindex', async () => {
    expect((await shopMeta(sp())).robots).toBeUndefined();
    expect(await urls()).toContain('https://craftofy.online/shop');
    expect((await shopMeta(sp({ category: 'Pottery' }))).robots).toEqual({ index: false, follow: true });
    expect(renderToStaticMarkup(await ShopPage(sp()))).toContain('data-live-catalog="products"');
  });
});
