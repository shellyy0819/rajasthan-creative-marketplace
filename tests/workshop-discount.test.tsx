import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { eq } from 'drizzle-orm';

vi.hoisted(() => { process.env.NEXTAUTH_SECRET = 'test-secret'; process.env.ADMIN_EMAILS = 'boss@x.co'; });
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/link', () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));
vi.mock('@/components/StoreProvider', () => ({ useStore: () => ({ openBooking: () => {} }) }));

import { workshopRequests, workshops } from '@/db/schema';
import { WorkshopCard } from '@/components/WorkshopCard';
import { WorkshopOffer } from '@/components/WorkshopOffer';
import { setMailSenderForTests } from '@/lib/mailer';
import { createWorkshop, updateWorkshop } from '@/lib/admin';
import { createWorkshopRequest } from '@/lib/workshop-requests';
import { draftForSeller } from '@/lib/seller-draft';
import { activeDiscount, discountSentence, discountUntilLabel, parseDiscount } from '@/lib/workshop-discount';
import { cityRef } from './helpers/cities';
import { getTestDb, makeSeller, resetTestDb } from './helpers/testdb';

beforeEach(async () => { await resetTestDb(); setMailSenderForTests(async () => {}); });

describe('parseDiscount', () => {
  const now = new Date('2026-12-09T10:00:00Z');
  it('is nothing when both are empty', () => {
    expect(parseDiscount(undefined, undefined, 99900)).toEqual({ discountPricePaise: null, discountUntil: null, discountCondition: null });
    expect(parseDiscount('', null, 99900)).toEqual({ discountPricePaise: null, discountUntil: null, discountCondition: null });
  });
  it('a price alone has no end; a price and a typed date and time end in India time', () => {
    expect(parseDiscount(79900, undefined, 99900)).toEqual({ discountPricePaise: 79900, discountUntil: null, discountCondition: null });
    const d = parseDiscount(79900, '2026-12-31T18:00', 99900, { requireFuture: true, now });
    expect(d.discountUntil?.toISOString()).toBe('2026-12-31T12:30:00.000Z'); // 18:00 in India is 12:30 UTC
  });
  it('takes back the ISO time the API gave out', () => {
    expect(parseDiscount(79900, '2026-12-31T12:30:00.000Z', 99900).discountUntil?.toISOString()).toBe('2026-12-31T12:30:00.000Z');
  });
  it('refuses a date with no price, a price that is not lower, a free listing, nonsense and a past end', () => {
    expect(() => parseDiscount(undefined, '2026-12-31T18:00', 99900)).toThrow(/needs the discounted price/);
    expect(() => parseDiscount(99900, undefined, 99900)).toThrow(/lower than the normal price \(Rs\. 999\)/);
    expect(() => parseDiscount(120000, undefined, 99900)).toThrow(/lower than/);
    expect(() => parseDiscount(5000, undefined, null)).toThrow(/free listing/);
    for (const bad of [0, -5, 50, 1.5, 'abc', NaN]) expect(() => parseDiscount(bad, undefined, 99900)).toThrow(/discountRupees/);
    expect(() => parseDiscount(79900, 'tomorrow', 99900)).toThrow(/discountUntil/);
    expect(() => parseDiscount(79900, '2026-12-01T18:00', 99900, { requireFuture: true, now })).toThrow(/in the future/);
    expect(parseDiscount(79900, '2026-12-01T18:00', 99900, { requireFuture: false }).discountPricePaise).toBe(79900); // an admin keeps an old one
  });
});

describe('the discount condition', () => {
  it('is kept trimmed, optional, and only with a price', () => {
    expect(parseDiscount(79900, undefined, 99900, { requireFuture: false, condition: '  Bring one more person  ' }).discountCondition).toBe('Bring one more person');
    expect(parseDiscount(79900, undefined, 99900, { requireFuture: false, condition: '   ' }).discountCondition).toBeNull();
    expect(parseDiscount(79900, undefined, 99900).discountCondition).toBeNull();
    expect(() => parseDiscount(undefined, undefined, 99900, { requireFuture: false, condition: 'Book early' })).toThrow(/discountCondition needs the discounted price/);
    expect(() => parseDiscount(79900, undefined, 99900, { requireFuture: false, condition: 'x'.repeat(201) })).toThrow(/discountCondition/);
  });
  it('is part of the discount shown, and does not end it', () => {
    expect(activeDiscount({ type: 'PAID', pricePaise: 99900, discountPricePaise: 79900, discountCondition: ' Book before 5 Jan ' })).toMatchObject({ paise: 79900, condition: 'Book before 5 Jan' });
  });
});

describe('activeDiscount', () => {
  const w = { type: 'PAID' as const, pricePaise: 99900, discountPricePaise: 79900 };
  const now = new Date('2026-12-09T10:00:00Z');
  it('applies with no end, applies before the end, and stops at the end', () => {
    expect(activeDiscount(w, now)).toEqual({ paise: 79900, until: null, condition: null });
    expect(activeDiscount({ ...w, discountUntil: '2026-12-09T10:00:01Z' }, now)?.paise).toBe(79900);
    expect(activeDiscount({ ...w, discountUntil: '2026-12-09T10:00:00Z' }, now)).toBeNull();
    expect(activeDiscount({ ...w, discountUntil: '2026-12-08T10:00:00Z' }, now)).toBeNull();
  });
  it('never applies to a free listing, or a price that is not below the normal one (the normal price was lowered since)', () => {
    expect(activeDiscount({ ...w, type: 'FREE' }, now)).toBeNull();
    expect(activeDiscount({ ...w, pricePaise: 70000 }, now)).toBeNull();
    expect(activeDiscount({ type: 'PAID', pricePaise: 99900 }, now)).toBeNull();
  });
  it('reads in India time', () => {
    expect(discountUntilLabel('2026-12-31T12:30:00.000Z')).toBe('31 Dec, 6:00 pm');
    expect(discountUntilLabel('2026-12-31T18:35:00.000Z')).toBe('1 Jan, 12:05 am');
    expect(discountSentence({ paise: 79900, until: '2026-12-31T12:30:00.000Z' })).toBe('Special price ₹799 till 31 Dec, 6:00 pm');
  });
});

const ok = {
  hostName: 'Urban Flea', contactName: 'Asha', phone: '+91 99898 98999', email: 'asha@flea.in', cityRef: cityRef('Jodhpur'), venue: 'Studio 9',
  title: 'Clay day', kind: 'workshop', description: 'Bowls.', startDate: '2027-02-05', priceType: 'PAID', priceRupees: 1199,
};
const inFuture = () => { const d = new Date(Date.now() + 5 * 86_400_000 + 5.5 * 3_600_000); return d.toISOString().slice(0, 16); }; // India wall-clock time, 5 days ahead

describe('a host asking for a discount in the request form', () => {
  it('stores the price (in paise) and when it ends, and hands them back', async () => {
    const until = inFuture();
    const r = await createWorkshopRequest({ ...ok, discountRupees: 999, discountUntil: until });
    expect(r).toMatchObject({ discountPricePaise: 99900 });
    expect(r.discountUntil).toBeTruthy();
    const [row] = await (await getTestDb()).select().from(workshopRequests).where(eq(workshopRequests.id, r.id));
    expect(row.discountPricePaise).toBe(99900);
    expect(row.discountUntil).toBeInstanceOf(Date);
  });
  it('keeps the host\'s condition, and refuses one with no price', async () => {
    const r = await createWorkshopRequest({ ...ok, discountRupees: 999, discountCondition: 'Bring one more person with you' });
    expect(r).toMatchObject({ discountPricePaise: 99900, discountCondition: 'Bring one more person with you' });
    const [row] = await (await getTestDb()).select().from(workshopRequests).where(eq(workshopRequests.id, r.id));
    expect(row.discountCondition).toBe('Bring one more person with you');
    await expect(createWorkshopRequest({ ...ok, discountCondition: 'Book early' })).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/discountCondition needs the discounted price/) });
    await expect(createWorkshopRequest({ ...ok, discountRupees: 999, discountCondition: 'x'.repeat(201) })).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/discountCondition/) });
  });
  it('both fields are optional: none, price only', async () => {
    const none = await createWorkshopRequest(ok);
    expect(none).not.toHaveProperty('discountPricePaise');
    const priceOnly = await createWorkshopRequest({ ...ok, discountRupees: 999 });
    expect(priceOnly).toMatchObject({ discountPricePaise: 99900 });
    expect(priceOnly).not.toHaveProperty('discountUntil');
  });
  it('is compared with the lowest price plan of an online class', async () => {
    const cls = { ...ok, kind: 'class', mode: 'online', cityRef: undefined, platform: 'Zoom', schedule: { days: ['mon'], time: '07:00', durationMin: 60 }, instagram: '@a', priceType: undefined, priceRupees: undefined,
      prices: [{ label: 'Per session', amountPaise: 50000, sessions: 1 }, { label: 'Monthly', amountPaise: 150000, sessions: 12 }] };
    expect(await createWorkshopRequest({ ...cls, discountRupees: 399 })).toMatchObject({ discountPricePaise: 39900 });
    await expect(createWorkshopRequest({ ...cls, discountRupees: 500 })).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/lower than the normal price \(Rs\. 500\)/) });
  });
  it('is refused with a message about the field: not lower, free, date alone, a past end', async () => {
    const cases: [Record<string, unknown>, RegExp][] = [
      [{ discountRupees: 1199 }, /discountRupees must be lower/], [{ discountRupees: 2000 }, /discountRupees must be lower/],
      [{ priceType: 'FREE', priceRupees: undefined, discountRupees: 100 }, /free listing/],
      [{ discountUntil: inFuture() }, /discountUntil needs the discounted price/], [{ discountRupees: 999, discountUntil: '2020-01-01T10:00' }, /discountUntil must be a date and time in the future/],
      [{ discountRupees: 'abc' }, /discountRupees/],
    ];
    for (const [bad, msg] of cases) await expect(createWorkshopRequest({ ...ok, ...bad })).rejects.toMatchObject({ status: 400, message: expect.stringMatching(msg) });
  });
});

describe('a listing with a discount (admin)', () => {
  const listing = (extra: Record<string, unknown> = {}) => ({
    title: 'Clay day', type: 'PAID', pricePaise: 119900, kind: 'workshop', mode: 'in_person', cityRef: cityRef('Jodhpur'), venue: 'Studio 9', date: '2099-02-05', time: '10:00', seats: 10,
    host: 'Studio', description: 'Bowls.', status: 'DRAFT', ...extra,
  });
  it('saves the price and end and shows them on the workshop; an edit can change or remove it', async () => {
    const w = await createWorkshop(listing({ discountPricePaise: 99900, discountUntil: '2099-01-31T18:00' }));
    expect(w).toMatchObject({ discountPricePaise: 99900, discountUntil: '2099-01-31T12:30:00.000Z' });
    const changed = await updateWorkshop(w.id, { discountPricePaise: 89900 });
    expect(changed).toMatchObject({ discountPricePaise: 89900, discountUntil: '2099-01-31T12:30:00.000Z' }); // the end stays
    const removed = await updateWorkshop(w.id, { discountPricePaise: null, discountUntil: null, discountCondition: null });
    expect(removed).not.toHaveProperty('discountPricePaise');
    expect(removed).not.toHaveProperty('discountUntil');
  });
  it('refuses a price that is not lower, and refuses lowering the normal price below the discount', async () => {
    await expect(createWorkshop(listing({ discountPricePaise: 119900 }))).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/lower than the normal price/) });
    const w = await createWorkshop(listing({ discountPricePaise: 99900 }));
    await expect(updateWorkshop(w.id, { pricePaise: 90000 })).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/lower than the normal price/) });
  });
  it('saves, changes and removes the condition with the discount', async () => {
    const w = await createWorkshop(listing({ discountPricePaise: 99900, discountCondition: 'Book before 5 Jan' }));
    expect(w.discountCondition).toBe('Book before 5 Jan');
    expect((await updateWorkshop(w.id, { discountCondition: 'Bring one more person' })).discountCondition).toBe('Bring one more person');
    const removed = await updateWorkshop(w.id, { discountPricePaise: null, discountUntil: null, discountCondition: null });
    expect(removed).not.toHaveProperty('discountCondition');
    await expect(updateWorkshop(w.id, { discountCondition: 'Book early' })).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/needs the discounted price/) });
  });
  it('a free listing cannot carry one', async () => {
    await expect(createWorkshop(listing({ type: 'FREE', pricePaise: 0, discountPricePaise: 5000 }))).rejects.toMatchObject({ status: 400 });
  });
  it('a seller\'s own request becomes their draft with the discount carried over', async () => {
    await makeSeller('abc@gmail.com', 'Abc Crafts');
    const created = await createWorkshopRequest({ ...ok, email: 'abc@gmail.com', discountRupees: 999, discountCondition: 'Bring one more person' }, { verifiedEmail: 'abc@gmail.com' });
    expect(created.alreadyVerified).toBe(true);
    await draftForSeller(created);
    const drafts = (await (await getTestDb()).select().from(workshops)).filter(w => w.title === 'Clay day');
    expect(drafts).toHaveLength(1);
    expect(drafts[0].discountPricePaise).toBe(99900);
    expect(drafts[0].discountCondition).toBe('Bring one more person');
  });
});

describe('what visitors see', () => {
  const base = { id: 'w1', title: 'Trinket tray painting', host: 'Linking House', venue: 'Santacruz', date: '2099-01-02', time: '15:00', type: 'PAID', pricePaise: 119900, prices: [], images: [], languages: ['Hindi'], level: null, seats: 10, booked: 2, kind: 'workshop', mode: 'in_person', instagram: null } as never;
  const soon = new Date(Date.now() + 3 * 86_400_000).toISOString();
  const past = new Date(Date.now() - 86_400_000).toISOString();
  it('the card strikes out the normal price, shows the special one and when it ends', () => {
    const html = renderToStaticMarkup(<WorkshopCard w={{ ...(base as object), discountPricePaise: 99900, discountUntil: soon } as never} />);
    expect(html).toMatch(/<s class="ws-price-was">₹1,199<\/s> ₹999/);
    expect(html).toContain('till ');
    expect(html).toContain('data-testid="workshop-offer"');
  });
  it('the card and the page show the condition in the host\'s words, escaped', () => {
    const w = { ...(base as object), discountPricePaise: 99900, discountCondition: 'Bring one more person <b>now</b>' } as never;
    const card = renderToStaticMarkup(<WorkshopCard w={w} />);
    expect(card).toContain('ws-offer-condition');
    expect(card).toContain('Bring one more person &lt;b&gt;now&lt;/b&gt;');
    const page = renderToStaticMarkup(<WorkshopOffer w={w as never} />);
    expect(page).toContain('Bring one more person &lt;b&gt;now&lt;/b&gt;');
    expect(page).toContain('per person'); // the special price is per person, like the normal one
    expect(renderToStaticMarkup(<WorkshopCard w={{ ...(w as object), discountUntil: past } as never} />)).not.toContain('ws-offer-condition'); // ended: gone with the discount
  });
  it('a price with no end shows no end', () => {
    const html = renderToStaticMarkup(<WorkshopCard w={{ ...(base as object), discountPricePaise: 99900 } as never} />);
    expect(html).toMatch(/<s class="ws-price-was">₹1,199<\/s> ₹999/);
    expect(html).not.toContain('till ');
  });
  it('once the time has passed the card is back to the normal price', () => {
    const html = renderToStaticMarkup(<WorkshopCard w={{ ...(base as object), discountPricePaise: 99900, discountUntil: past } as never} />);
    expect(html).toContain('₹1,199');
    expect(html).not.toContain('ws-price-was');
    expect(html).not.toContain('workshop-offer');
  });
  it('a card without a discount is unchanged', () => {
    const html = renderToStaticMarkup(<WorkshopCard w={base} />);
    expect(html).not.toContain('ws-price-was');
    expect(html).toContain('<b>₹1,199</b>');
  });
  it('the page offer line names the special price, the normal one and the end; nothing when ended', () => {
    const live = renderToStaticMarkup(<WorkshopOffer w={{ type: 'PAID', pricePaise: 119900, discountPricePaise: 99900, discountUntil: soon }} />);
    expect(live).toContain('Special price ₹999');
    expect(live).toContain('<s>₹1,199</s>');
    expect(live).toContain('till ');
    expect(renderToStaticMarkup(<WorkshopOffer w={{ type: 'PAID', pricePaise: 119900, discountPricePaise: 99900, discountUntil: past }} />)).toBe('');
    expect(renderToStaticMarkup(<WorkshopOffer w={{ type: 'PAID', pricePaise: 119900 }} />)).toBe('');
  });
});
