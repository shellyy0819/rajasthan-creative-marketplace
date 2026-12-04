import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { eq } from 'drizzle-orm';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
const authMock = vi.hoisted(() => vi.fn());
vi.mock('@/auth', () => ({ auth: authMock }));

import { POST as requestRoute } from '@/app/api/profile/email/request/route';
import { POST as confirmRoute } from '@/app/api/profile/email/confirm/route';
import { GET as getProfile, PUT as putProfile } from '@/app/api/profile/route';
import { sellerProfiles } from '@/db/schema';
import { resetLimitersForTests } from '@/lib/engagement-limits';
import { setMailSenderForTests, type Mail } from '@/lib/mailer';
import { getTestDb, makeSeller, resetTestDb } from './helpers/testdb';

process.env.NEXTAUTH_SECRET = 'test-secret';
const as = (email: string | null, role = 'seller') => authMock.mockResolvedValue(email ? { user: { email, role } } : null);
const post = (route: (r: Request) => Promise<Response>, body: unknown) =>
  route(new Request('http://x/api/profile/email', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }));
let sent: Mail[] = [];
const lastCode = () => /is (\d{6})\./.exec(sent.at(-1)?.text ?? '')?.[1] ?? '';
let sellerId = '';

beforeEach(async () => {
  await resetTestDb(); resetLimitersForTests(); sent = [];
  setMailSenderForTests(async m => { sent.push(m); });
  sellerId = (await makeSeller('alpha@x.co', 'Alpha Crafts')).id;
  const d = await getTestDb();
  await d.update(sellerProfiles).set({ publicEmail: 'alpha@x.co', onboardedAt: new Date() }).where(eq(sellerProfiles.userId, sellerId));
  as('alpha@x.co');
});
afterEach(() => setMailSenderForTests(null));

describe('POST /api/profile/email/request and /confirm', () => {
  it('a seller changes the public email with a code, and sees it in GET /api/profile', async () => {
    const r = await post(requestRoute, { kind: 'public', email: 'shop@alpha.in' });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ sentTo: 'shop@alpha.in' });
    expect(sent[0].to).toBe('shop@alpha.in');
    const c = await post(confirmRoute, { kind: 'public', code: lastCode() });
    expect(c.status).toBe(200);
    expect(await c.json()).toMatchObject({ publicEmail: 'shop@alpha.in' });
    expect(await (await getProfile()).json()).toMatchObject({ publicEmail: 'shop@alpha.in' });
  });
  it('a seller sets a private email, and the private email stays out of the public mappers', async () => {
    await post(requestRoute, { kind: 'private', email: 'home@alpha.in' });
    const c = await post(confirmRoute, { kind: 'private', code: lastCode() });
    expect(await c.json()).toMatchObject({ privateEmail: 'home@alpha.in', publicEmail: 'alpha@x.co' });
    // Give the seller a live product so they have a public maker page, then look at everything a customer can load.
    const { createProduct } = await import('@/lib/admin');
    const { artistSlug } = await import('@/lib/artist-slug');
    const { getArtist } = await import('@/lib/artists');
    const { listProducts } = await import('@/lib/catalog');
    const { products } = await import('@/db/schema');
    const { cityRef } = await import('./helpers/cities');
    const made = await createProduct({ name: 'Lac Bangle', category: 'Accessories', cityRef: cityRef('Jodhpur'), pricePaise: 12000, description: 'Hand-set.', stock: 3 }, { email: 'alpha@x.co', role: 'seller' });
    await (await getTestDb()).update(products).set({ status: 'APPROVED' }).where(eq(products.id, made.id));
    const page = JSON.stringify(await getArtist(artistSlug('Alpha Crafts', sellerId)));
    const shelf = JSON.stringify(await listProducts());
    expect(page).toContain('alpha@x.co'); expect(shelf).toContain('alpha@x.co'); // the public email is public
    expect(page).not.toContain('home@alpha.in'); expect(shelf).not.toContain('home@alpha.in');
  });
  it('a wrong code is a 400 and changes nothing', async () => {
    await post(requestRoute, { kind: 'public', email: 'shop@alpha.in' });
    const c = await post(confirmRoute, { kind: 'public', code: lastCode() === '123456' ? '654321' : '123456' });
    expect(c.status).toBe(400);
    expect(await (await getProfile()).json()).toMatchObject({ publicEmail: 'alpha@x.co' });
  });
  it('needs a signed-in seller or admin; customers and signed-out visitors are refused', async () => {
    as(null);
    expect((await post(requestRoute, { kind: 'public', email: 'a@b.co' })).status).toBe(401);
    as('buyer@x.co', 'customer');
    expect((await post(requestRoute, { kind: 'public', email: 'a@b.co' })).status).toBe(403);
    expect((await post(confirmRoute, { kind: 'public', code: '123456' })).status).toBe(403);
    expect(sent).toHaveLength(0);
  });
  it('a seller can only change their own email: no userId is read from the body', async () => {
    const other = (await makeSeller('beta@x.co', 'Beta Crafts')).id;
    await post(requestRoute, { kind: 'public', email: 'shop@alpha.in', userId: other });
    const c = await post(confirmRoute, { kind: 'public', code: lastCode(), userId: other });
    expect(c.status).toBe(200);
    const d = await getTestDb();
    expect((await d.select().from(sellerProfiles).where(eq(sellerProfiles.userId, other)))[0].publicEmail).not.toBe('shop@alpha.in');
  });
  it('is limited to 20 calls an hour per account', async () => {
    let last = 0;
    for (let i = 0; i < 21; i++) last = (await post(confirmRoute, { kind: 'public', code: '123456' })).status;
    expect(last).toBe(429);
  });
});

describe('the profile form no longer overwrites the public email', () => {
  it('an onboarded seller still cannot edit the profile (locked), so the saved public email stays', async () => {
    await post(requestRoute, { kind: 'public', email: 'shop@alpha.in' });
    await post(confirmRoute, { kind: 'public', code: lastCode() });
    const r = await putProfile(new Request('http://x/api/profile', { method: 'PUT', body: JSON.stringify({ displayName: 'Alpha Crafts' }), headers: { 'content-type': 'application/json' } }));
    expect(r.status).toBe(403);
    expect(await (await getProfile()).json()).toMatchObject({ publicEmail: 'shop@alpha.in' });
  });
  it('before onboarding, saving the profile keeps a changed public email instead of resetting it to the account email', async () => {
    const d = await getTestDb();
    await d.update(sellerProfiles).set({ onboardedAt: null, publicEmail: 'shop@alpha.in' }).where(eq(sellerProfiles.userId, sellerId));
    const r = await putProfile(new Request('http://x/api/profile', { method: 'PUT', body: JSON.stringify({ displayName: 'Alpha Crafts' }), headers: { 'content-type': 'application/json' } }));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ publicEmail: 'shop@alpha.in' });
  });
});
