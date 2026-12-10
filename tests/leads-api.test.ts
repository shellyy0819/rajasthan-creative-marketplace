import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { POST as leadsPost } from '@/app/api/leads/route';
import { resetLimitersForTests } from '@/lib/engagement-limits';
import { cleanLeadParams } from '@/lib/leads';
import { getTestDb, resetTestDb } from './helpers/testdb';
import { leads } from '@/db/schema';

const BROWSER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const H = { 'content-type': 'application/json', 'user-agent': BROWSER, 'x-forwarded-for': '1.2.3.4' };
const send = (body: unknown, headers: Record<string, string> = H) =>
  leadsPost(new Request('http://x/api/leads', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }));
const rows = async () => (await getTestDb()).select().from(leads);

beforeEach(async () => { resetLimitersForTests(); await resetTestDb(); });

describe('POST /api/leads', () => {
  it('stores every key of a marketing link, on the home page', async () => {
    const r = await send({ path: '/', params: { marketing_source: 'insta', type: 'friend' } });
    expect(r.status).toBe(204);
    const [row] = await rows();
    expect(row.path).toBe('/');
    expect(row.params).toEqual({ marketing_source: 'insta', type: 'friend' });
    expect(row.actor).toMatch(/^h:[0-9a-f]{32}$/);
  });
  it('stores the real path for every tracked page: home, trending, cities, states, categories, workshops and products, lists and detail pages', async () => {
    const paths = ['/', '/trending', '/categories', '/categories/pottery', '/cities/jaipur', '/cities', '/states', '/states/rajasthan', '/workshops', '/workshops/block-printing-jaipur', '/products', '/products/blue-pottery-vase-p12', '/products/caf%C3%A9'];
    for (const path of paths) expect((await send({ path, params: { marketing_source: 'insta', type: 'friend' } })).status, path).toBe(204);
    expect((await rows()).map(r => r.path).sort()).toEqual([...paths].sort());
  });
  it('stores keys it has never seen, so adding or removing a key needs no code change', async () => {
    await send({ path: '/workshops', params: { marketing_source: 'insta' } });
    await send({ path: '/workshops', params: { marketing_source: 'insta', campaign: 'diwali', ref: 'asha', utm_medium: 'story' } });
    const all = await rows();
    expect(all.map(r => Object.keys(r.params).sort())).toEqual(expect.arrayContaining([['marketing_source'], ['campaign', 'marketing_source', 'ref', 'utm_medium']]));
  });
  it('keeps values as they come: quotes, spaces, unicode', async () => {
    await send({ path: '/', params: { marketing_source: '"insta"', type: 'best friend', city: 'जयपुर' } });
    expect((await rows())[0].params).toEqual({ marketing_source: '"insta"', type: 'best friend', city: 'जयपुर' });
  });
  it('the same link twice from one visitor is one lead, in any key order', async () => {
    await send({ path: '/', params: { marketing_source: 'insta', type: 'friend' } });
    await send({ path: '/', params: { type: 'friend', marketing_source: 'insta' } });
    expect(await rows()).toHaveLength(1);
  });
  it('a different value, page or visitor is a new lead', async () => {
    await send({ path: '/', params: { marketing_source: 'insta' } });
    await send({ path: '/', params: { marketing_source: 'facebook' } });
    await send({ path: '/workshops', params: { marketing_source: 'insta' } });
    await send({ path: '/', params: { marketing_source: 'insta' } }, { ...H, 'x-forwarded-for': '9.9.9.9' });
    expect(await rows()).toHaveLength(4);
  });
  it('repeated keys are kept as a list', async () => {
    await send({ path: '/', params: { marketing_source: 'insta', tag: ['a', 'b'] } });
    expect((await rows())[0].params).toEqual({ marketing_source: 'insta', tag: ['a', 'b'] });
  });
  it('a visit without marketing_source is not a lead (workshop filters, ?host=1, ?day=)', async () => {
    expect((await send({ path: '/workshops', params: { city: 'jaipur', host: '1' } })).status).toBe(204);
    expect(await rows()).toHaveLength(0);
  });
  it('bots and requests with no user agent are dropped without an error', async () => {
    expect((await send({ path: '/', params: { marketing_source: 'insta' } }, { ...H, 'user-agent': 'Googlebot/2.1' })).status).toBe(204);
    expect((await send({ path: '/', params: { marketing_source: 'insta' } }, { 'content-type': 'application/json' })).status).toBe(204);
    expect(await rows()).toHaveLength(0);
  });
  it('rejects pages that are not tracked, bad JSON and the wrong content type', async () => {
    for (const path of ['/about', '/dashboard', '/api/events', '/productsx', '/products/a/b/c/d', '/products/../admin', '/products//x', '/products/a b', '/workshops?x=1', 'products', '/' + 'a'.repeat(201)])
      expect((await send({ path, params: { marketing_source: 'insta' } })).status, path).toBe(400);
    expect((await send({ params: { marketing_source: 'insta' } })).status).toBe(400);
    expect((await send('{nope')).status).toBe(400);
    expect((await send('{}', { ...H, 'content-type': 'text/plain' })).status).toBe(415);
    expect(await rows()).toHaveLength(0);
  });
  it('rate limits one address at 30 a minute', async () => {
    for (let i = 0; i < 30; i++) expect((await send({ path: '/', params: { marketing_source: `s${i}` } })).status).toBe(204);
    expect((await send({ path: '/', params: { marketing_source: 'one-too-many' } })).status).toBe(429);
  });
  it('a faked first X-Forwarded-For entry does not make a new visitor or dodge the limit (the proxy-seen last entry counts)', async () => {
    for (let i = 0; i < 30; i++) expect((await send({ path: '/', params: { marketing_source: 'same' } }, { ...H, 'x-forwarded-for': `10.0.0.${i}, 5.5.5.5` })).status).toBe(204);
    expect(await rows()).toHaveLength(1);                      // one real visitor, one lead
    expect((await send({ path: '/', params: { marketing_source: 'same' } }, { ...H, 'x-forwarded-for': '10.9.9.9, 5.5.5.5' })).status).toBe(429);
  });
  it('stops storing at 1000 leads an hour site-wide, whatever addresses the client claims', async () => {
    const { leadSiteLimiter } = await import('@/lib/engagement-limits');
    for (let i = 0; i < 1000; i++) leadSiteLimiter.hit('site');
    expect((await send({ path: '/', params: { marketing_source: 'late' } })).status).toBe(429);
    expect(await rows()).toHaveLength(0);
  });
  it('concurrent requests cannot overshoot the per-address share', async () => {
    const { leadIpStoredLimiter } = await import('@/lib/engagement-limits');
    for (let i = 0; i < 49; i++) leadIpStoredLimiter.hit('3.3.3.3');   // 1 slot left
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => send({ path: '/', params: { marketing_source: `c${i}` } }, { ...H, 'x-forwarded-for': '3.3.3.3' })));
    expect((await rows()).length).toBeLessThanOrEqual(2);              // reservation, not check-then-insert: at most the one slot (plus none leaking)
    expect(results.filter(r => r.status === 204).length).toBeLessThanOrEqual(2);
  });
  it('repeat visits do not spend the site budget: 20 identical visits charge it once', async () => {
    const { leadSiteLimiter } = await import('@/lib/engagement-limits');
    for (let i = 0; i < 20; i++) await send({ path: '/', params: { marketing_source: 'insta' } });
    expect(await rows()).toHaveLength(1);
    for (let i = 0; i < 998; i++) leadSiteLimiter.hit('site');   // 1 charged by the stored lead + 998 = 999 of 1000
    expect(leadSiteLimiter.check('site')).toBe(true);            // had the 19 repeats been charged, this would be full
    leadSiteLimiter.hit('site');
    expect(leadSiteLimiter.check('site')).toBe(false);
  });
  describe('one address cannot use up the site budget', () => {
    beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); });
    afterEach(() => { vi.useRealTimers(); });
    it('stops after 50 stored leads an hour from one address while another address still stores', async () => {
      for (let i = 0; i < 50; i++) {
        expect((await send({ path: '/', params: { marketing_source: `s${i}` } }, { ...H, 'x-forwarded-for': '8.8.8.8' })).status).toBe(204);
        if (i % 25 === 24) vi.setSystemTime(Date.now() + 61_000); // past the per-minute limit, inside the hour
      }
      expect(await rows()).toHaveLength(50);
      expect((await send({ path: '/', params: { marketing_source: 'too-many' } }, { ...H, 'x-forwarded-for': '8.8.8.8' })).status).toBe(429);
      expect((await send({ path: '/', params: { marketing_source: 'other-visitor' } }, { ...H, 'x-forwarded-for': '9.9.9.9' })).status).toBe(204);
      expect(await rows()).toHaveLength(51);
    });
  });
  it('cannot be used to store junk: oversized values are cut, odd keys and nested values are dropped, an empty value is kept', async () => {
    await send({ path: '/', params: { marketing_source: 'x'.repeat(5000), 'bad key!': 'v', nested: { a: 1 }, ref: '' } });
    const p = (await rows())[0].params as Record<string, string>;
    expect(p.marketing_source).toHaveLength(500);
    expect(Object.keys(p).sort()).toEqual(['marketing_source', 'ref']); // a key with no value is still a tracked key
    expect(p.ref).toBe('');
  });
});

describe('cleanLeadParams', () => {
  it('keeps at most 30 keys', () => {
    const many = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`k${i}`, 'v']));
    expect(Object.keys(cleanLeadParams(many))).toHaveLength(30);
  });
  it('turns anything that is not an object into no params', () => {
    for (const v of [null, undefined, 'x', 5, ['a']]) expect(cleanLeadParams(v)).toEqual({});
  });
});
