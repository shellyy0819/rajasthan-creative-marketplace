import { eq } from 'drizzle-orm';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const authMock = vi.hoisted(() => vi.fn());
vi.hoisted(() => { process.env.NEXTAUTH_SECRET = 'test-secret'; });
vi.mock('@/auth', () => ({ auth: authMock }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { POST } from '@/app/api/repeat-requests/route';
import { POST as VERIFY } from '@/app/api/repeat-requests/verify/route';
import { POST as RESEND } from '@/app/api/repeat-requests/resend/route';
import { PATCH } from '@/app/api/repeat-requests/[id]/route';
import { getDb } from '@/db/client';
import { workshopRepeatRequests as T, workshops as W } from '@/db/schema';
import { createWorkshop } from '@/lib/admin';
import { resetLimitersForTests } from '@/lib/engagement-limits';
import { setMailSenderForTests, type Mail } from '@/lib/mailer';
import { cityRef } from './helpers/cities';
import { resetTestDb } from './helpers/testdb';

const J = { 'content-type': 'application/json' };
const event = { title: 'Lac Craft', type: 'PAID', pricePaise: 30000, cityRef: cityRef('Jodhpur'), venue: 'Studio 9', date: '2099-12-01', time: '16:30', seats: 8, host: 'Marwar Lac', description: 'Learn lac craft.', status: 'APPROVED' };
let mails: Mail[] = [];
const lastCode = () => /is (\d{6})\./.exec([...mails].reverse().find(m => m.subject === 'Your Craftofy verification code')?.text ?? '')?.[1] ?? '';
const send = (handler: (r: Request) => Promise<Response>, b: unknown, headers: Record<string, string> = { ...J, 'x-forwarded-for': '1.1.1.1' }) =>
  handler(new Request('http://x/api/repeat-requests', { method: 'POST', headers, body: typeof b === 'string' ? b : JSON.stringify(b) }));
const post = (b: unknown, headers?: Record<string, string>) => send(POST, b, headers);
let workshopId = '';
const body = () => ({ workshopId, kind: 'again', name: 'Maya Sharma', email: 'maya@example.com', phone: '9876543210', message: 'Weekends work best.' });

beforeEach(async () => {
  authMock.mockReset(); authMock.mockResolvedValue(null); mails = []; resetLimitersForTests();
  setMailSenderForTests(async m => { mails.push(m); });
  await resetTestDb();
  const w = await createWorkshop(event);
  await getDb().update(W).set({ startsAt: new Date('2020-03-01T10:00:00Z') }).where(eq(W.id, w.id));
  workshopId = w.id;
});
afterEach(() => setMailSenderForTests(null));

describe('POST /api/repeat-requests (public)', () => {
  it('201 with the request id and needsCode, and a code mail to the typed address', async () => {
    const r = await post(body());
    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({ ok: true, id: expect.any(String), needsCode: true });
    expect(mails.map(m => m.to)).toEqual(['maya@example.com']);
  });
  it('a filled honeypot pretends success and stores nothing', async () => {
    const r = await post({ ...body(), companyWebsite: 'http://spam.example' });
    expect(r.status).toBe(201);
    expect(await getDb().select().from(T)).toHaveLength(0);
    expect(mails).toHaveLength(0);
  });
  it('rejects a bad body with 400 and a non-JSON content type with 415', async () => {
    expect((await post({ ...body(), email: 'nope' })).status).toBe(400);
    expect((await post('x=1', { 'content-type': 'text/plain', 'x-forwarded-for': '1.1.1.1' })).status).toBe(415);
  });
  it('limits by the address the proxy saw, not by the first (client-supplied) X-Forwarded-For entry', async () => {
    for (let i = 0; i < 5; i++) expect((await post({ ...body(), email: `q${i}@example.com` }, { ...J, 'x-forwarded-for': `10.0.0.${i}, 7.7.7.7` })).status).toBe(201);
    expect((await post({ ...body(), email: 'q9@example.com' }, { ...J, 'x-forwarded-for': '10.0.0.99, 7.7.7.7' })).status).toBe(429);
  });
  it('limits code checks and re-sends by the proxy address too', async () => {
    const { id } = await (await post(body())).json();
    for (let i = 0; i < 30; i++) await send(VERIFY, { id, code: 'abc' }, { ...J, 'x-forwarded-for': `10.1.0.${i}, 8.8.8.8` });
    const blocked = await send(VERIFY, { id, code: 'abc' }, { ...J, 'x-forwarded-for': '10.1.0.99, 8.8.8.8' });
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error).toBe('Too many requests.'); // the limiter, not the code-try or one-minute rules
    expect((await send(RESEND, { id }, { ...J, 'x-forwarded-for': '10.1.0.100, 8.8.8.8' })).status).toBe(429);
  });
  it('limits one address to 5 posts an hour: the sixth is 429, another address is fine', async () => {
    for (let i = 0; i < 5; i++) expect((await post({ ...body(), email: `p${i}@example.com` })).status).toBe(201);
    const blocked = await post({ ...body(), email: 'p9@example.com' });
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error).toBe('Too many requests.');
    expect((await post({ ...body(), email: 'p9@example.com' }, { ...J, 'x-forwarded-for': '2.2.2.2' })).status).toBe(201);
  });
});

describe('POST /api/repeat-requests/verify and /resend', () => {
  it('a wrong code is 400, the right one is 200 and mails the host side once', async () => {
    const { id } = await (await post(body())).json();
    expect((await send(VERIFY, { id, code: '000000' })).status).toBe(400);
    const ok = await send(VERIFY, { id, code: lastCode() });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true });
    expect(mails.filter(m => m.subject !== 'Your Craftofy verification code')).toHaveLength(1);
  });
  it('resend inside a minute is 429; an unknown id is 404', async () => {
    const { id } = await (await post(body())).json();
    expect((await send(RESEND, { id })).status).toBe(429);
    expect((await send(RESEND, { id: '00000000-0000-4000-8000-000000000000' })).status).toBe(404);
  });
});

describe('PATCH /api/repeat-requests/:id (admin closes)', () => {
  const patch = (id: string, b: unknown) => PATCH(new Request(`http://x/api/repeat-requests/${id}`, { method: 'PATCH', headers: J, body: JSON.stringify(b) }), { params: Promise.resolve({ id }) });
  const confirmed = async () => { const { id } = await (await post(body())).json(); await send(VERIFY, { id, code: lastCode() }); return id as string; };

  it('401 anonymous, 403 sellers and customers, and nothing changes', async () => {
    const id = await confirmed();
    expect((await patch(id, { closed: true })).status).toBe(401);
    for (const role of ['customer', 'seller']) { authMock.mockResolvedValue({ user: { email: 'x@x.co', role } }); expect((await patch(id, { closed: true })).status).toBe(403); }
    expect((await getDb().select().from(T))[0].closedAt).toBeNull();
  });
  it('an admin closes and reopens; junk bodies are 400', async () => {
    const id = await confirmed();
    authMock.mockResolvedValue({ user: { email: 'root@x.co', role: 'admin' } });
    const closed = await patch(id, { closed: true });
    expect(closed.status).toBe(200);
    expect(await closed.json()).toMatchObject({ id, phone: '9876543210', closedAt: expect.any(String) });
    expect((await (await patch(id, { closed: false })).json()).closedAt).toBeNull();
    for (const b of [{}, { closed: 'yes' }, [], null]) expect((await patch(id, b)).status).toBe(400);
  });
});

describe('code expiry through the API', () => {
  afterEach(() => { vi.useRealTimers(); });
  const later = (ms: number) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(Date.now() + ms)); };
  const hostMails = () => mails.filter(m => m.subject !== 'Your Craftofy verification code');

  it('verify accepts the code at 9:59 (200)', async () => {
    const { id } = await (await post(body())).json();
    const code = lastCode();
    later(9 * 60_000 + 59_000);
    expect((await send(VERIFY, { id, code })).status).toBe(200);
    expect(hostMails()).toHaveLength(1);
  });

  it('verify refuses the right code at 10:01 (400 expired, no host mail); resend, then the new code is 200', async () => {
    const { id } = await (await post(body())).json();
    const old = lastCode();
    later(10 * 60_000 + 1_000);
    const late = await send(VERIFY, { id, code: old });
    expect(late.status).toBe(400);
    expect((await late.json()).error).toMatch(/expired/i);
    expect(hostMails()).toHaveLength(0);
    expect((await send(RESEND, { id })).status).toBe(200);
    const fresh = lastCode();
    expect((await send(VERIFY, { id, code: fresh })).status).toBe(200);
    expect(hostMails()).toHaveLength(1);
  });

  it('the new code is itself good for 10 minutes from the resend, not from the first send', async () => {
    const { id } = await (await post(body())).json();
    later(8 * 60_000);
    expect((await send(RESEND, { id })).status).toBe(200);
    const fresh = lastCode();
    later(8 * 60_000); // 16 minutes after the first send, 8 after the resend
    expect((await send(VERIFY, { id, code: fresh })).status).toBe(200);
  });
});
