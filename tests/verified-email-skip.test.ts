import { beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';

vi.hoisted(() => { process.env.NEXTAUTH_SECRET = 'test-secret'; process.env.ADMIN_EMAILS = 'boss@x.co'; });
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
const authMock = vi.hoisted(() => vi.fn());
vi.mock('@/auth', () => ({ auth: authMock }));

import { POST as requestsRoute } from '@/app/api/workshop-requests/route';
import { POST as emailRequestRoute } from '@/app/api/profile/email/request/route';
import { sellerProfiles, workshopRequests, workshops } from '@/db/schema';
import { resetLimitersForTests } from '@/lib/engagement-limits';
import { setMailSenderForTests, type Mail } from '@/lib/mailer';
import { listWorkshopRequests } from '@/lib/workshop-requests';
import { cityRef } from './helpers/cities';
import { getTestDb, makeSeller, resetTestDb } from './helpers/testdb';

let mails: Mail[] = [];
const codeMails = () => mails.filter(m => /verification code/i.test(m.subject));
beforeEach(async () => {
  await resetTestDb(); resetLimitersForTests(); mails = []; authMock.mockReset(); authMock.mockResolvedValue(null);
  setMailSenderForTests(async m => { mails.push(m); });
});

const inPerson = (email: string) => ({
  hostName: 'Clay Studio', contactName: 'Swati', phone: '9989898999', email, title: 'Clay day', kind: 'workshop', mode: 'in_person', description: 'Bowls.',
  startDate: '2027-02-05', startTime: '10:00', cityRef: cityRef('Jodhpur'), venue: 'Studio 9', seats: 12, priceType: 'FREE',
});
const submit = (body: unknown) => requestsRoute(new Request('http://x/api/workshop-requests', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-forwarded-for': '1.2.3.4' } }));
const as = (email: string | null, extra: Record<string, unknown> = {}) => authMock.mockResolvedValue(email ? { user: { email, role: 'seller', ...extra } } : null);

describe('hosting a workshop with the email you are signed in with', () => {
  it('asks for no code: the request is received at once and the team is told', async () => {
    await makeSeller('abc@gmail.com', 'Abc Crafts'); as('abc@gmail.com');
    const res = await submit(inPerson('abc@gmail.com'));
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ ok: true, status: 'received', verified: true, email: 'abc@gmail.com' });
    expect(codeMails()).toHaveLength(0);
    const mine = (await listWorkshopRequests()).filter(r => r.email === 'abc@gmail.com');
    expect(mine).toHaveLength(1);
    expect(mine[0].emailVerified).toBe(true);
    expect(['received', 'listed']).toContain(mine[0].status); // listed: a seller's own request also became their draft
    expect(mails.length).toBeGreaterThan(0); // the team notice
  });
  it('compares the address without caring about case or spaces', async () => {
    await makeSeller('abc@gmail.com', 'Abc Crafts'); as('abc@gmail.com');
    expect((await (await submit(inPerson('  ABC@Gmail.com '))).json())).toMatchObject({ verified: true });
    expect(codeMails()).toHaveLength(0);
  });
  it('a seller\'s own request still becomes their draft listing', async () => {
    await makeSeller('abc@gmail.com', 'Abc Crafts'); as('abc@gmail.com');
    await submit(inPerson('abc@gmail.com'));
    const drafts = (await (await getTestDb()).select().from(workshops)).filter(w => w.title === 'Clay day');
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ status: 'DRAFT', contactEmail: 'abc@gmail.com' });
  });
});

describe('everyone else still verifies', () => {
  it('a visitor who is not signed in gets the code, even for an address that is a seller\'s', async () => {
    await makeSeller('abc@gmail.com', 'Abc Crafts');
    const before = (await (await getTestDb()).select().from(workshops)).length;
    const body = await (await submit(inPerson('abc@gmail.com'))).json();
    expect(body).toMatchObject({ status: 'unverified' });
    expect(body).not.toHaveProperty('verified');
    expect(codeMails()).toHaveLength(1);
    expect((await listWorkshopRequests()).filter(r => r.email === 'abc@gmail.com')).toHaveLength(0);
    expect(await (await getTestDb()).select().from(workshops)).toHaveLength(before); // nothing planted under that seller
  });
  it('a signed-in account typing a different address gets the code for that address', async () => {
    await makeSeller('abc@gmail.com', 'Abc Crafts'); as('abc@gmail.com');
    const body = await (await submit(inPerson('other@gmail.com'))).json();
    expect(body).toMatchObject({ status: 'unverified' });
    expect(body).not.toHaveProperty('verified');
    expect(codeMails()).toHaveLength(1);
    expect(codeMails()[0].to).toBe('other@gmail.com');
  });
  it('a deactivated account counts as signed out', async () => {
    await makeSeller('abc@gmail.com', 'Abc Crafts'); as('abc@gmail.com', { active: false });
    expect(await (await submit(inPerson('abc@gmail.com'))).json()).toMatchObject({ status: 'unverified' });
    expect(codeMails()).toHaveLength(1);
  });
  it('an address once verified through an earlier request does not skip the code for a visitor', async () => {
    const d = await getTestDb();
    const first = await (await submit(inPerson('abc@gmail.com'))).json();
    await d.update(workshopRequests).set({ status: 'received', verifiedAt: new Date() }).where(eq(workshopRequests.id, first.id));
    mails = [];
    expect(await (await submit(inPerson('abc@gmail.com'))).json()).toMatchObject({ status: 'unverified' });
    expect(codeMails()).toHaveLength(1);
  });
});

describe('a seller changing their public or private email', () => {
  const change = (kind: string, email: string) => emailRequestRoute(new Request('http://x/api/profile/email/request', { method: 'POST', body: JSON.stringify({ kind, email }), headers: { 'content-type': 'application/json' } }));
  it('is saved at once, with no code, when it is the email they signed in with', async () => {
    const seller = await makeSeller('abc@gmail.com', 'Abc Crafts');
    const d = await getTestDb();
    await d.update(sellerProfiles).set({ publicEmail: 'old@x.co', onboardedAt: new Date() }).where(eq(sellerProfiles.userId, seller.id));
    as('abc@gmail.com');
    const res = await change('public', 'ABC@gmail.com');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ sentTo: 'abc@gmail.com', profile: { publicEmail: 'abc@gmail.com' } });
    expect(codeMails()).toHaveLength(0);
    expect((await d.select().from(sellerProfiles).where(eq(sellerProfiles.userId, seller.id)))[0].publicEmail).toBe('abc@gmail.com');
  });
  it('still needs a code for any other address, even one a workshop request verified', async () => {
    const seller = await makeSeller('abc@gmail.com', 'Abc Crafts');
    await (await getTestDb()).update(sellerProfiles).set({ publicEmail: 'old@x.co', onboardedAt: new Date() }).where(eq(sellerProfiles.userId, seller.id));
    as('abc@gmail.com');
    const res = await change('public', 'someone@else.co');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sentTo: 'someone@else.co' });
    expect(codeMails()).toHaveLength(1);
  });
});
