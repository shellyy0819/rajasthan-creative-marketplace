import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => { process.env.NEXTAUTH_SECRET = 'test-secret'; process.env.NEXT_PUBLIC_SITE_URL = 'https://craftofy.test'; });
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { getDb } from '@/db/client';
import { workshopRepeatRequests as T, workshops as W } from '@/db/schema';
import { createWorkshop } from '@/lib/admin';
import { setMailSenderForTests, type Mail } from '@/lib/mailer';
import {
  createRepeatRequest, listRepeatRequestsAdmin, listRepeatRequestsFor, purgeOldRepeatRequests, repeatRequestMail, resendRepeatRequestCode,
  setRepeatRequestClosed, verifyRepeatRequestCode, listWorkshopHostNames,
} from '@/lib/repeat-requests';
import { listWorkshopBookings } from '@/lib/workshop-bookings';
import { cityRef } from './helpers/cities';
import { makeSeller, resetTestDb } from './helpers/testdb';

const event = { title: 'Lac Craft', type: 'PAID', pricePaise: 30000, cityRef: cityRef('Jodhpur'), venue: 'Studio 9', date: '2099-12-01', time: '16:30', seats: 8, host: 'Marwar Lac', description: 'Learn lac craft.', status: 'APPROVED' };
let mails: Mail[] = [];
const CODE_SUBJECT = 'Your Craftofy verification code';
const lastCode = () => /is (\d{6})\./.exec([...mails].reverse().find(m => m.subject === CODE_SUBJECT)?.text ?? '')?.[1] ?? '';
const hostMails = () => mails.filter(m => m.subject !== CODE_SUBJECT);
const rows = () => getDb().select().from(T);

/** An ended workshop: made like any other, then moved into the past. */
async function ended(over: Record<string, unknown> = {}) {
  const w = await createWorkshop({ ...event, ...over });
  await getDb().update(W).set({ startsAt: new Date('2020-03-01T10:00:00Z') }).where(eq(W.id, w.id));
  return w;
}
const ask = (workshopId: string, over: Record<string, unknown> = {}) =>
  createRepeatRequest({ workshopId, kind: 'again', name: 'Maya Sharma', email: 'maya@example.com', phone: '98765 43210', message: 'Weekends work best.', ...over });
/** Asks and confirms in one go. */
async function confirmed(workshopId: string, over: Record<string, unknown> = {}) {
  const { id } = await ask(workshopId, over);
  const r = await verifyRepeatRequestCode(id, lastCode());
  return { id, ...r };
}

beforeEach(async () => { mails = []; setMailSenderForTests(async m => { mails.push(m); }); await resetTestDb(); });
afterEach(() => setMailSenderForTests(null));

describe('asking', () => {
  it('saves an unverified row and emails a code to the typed address only', async () => {
    const w = await ended();
    const r = await ask(w.id);
    expect(r.needsCode).toBe(true);
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toBe('maya@example.com');
    expect(mails[0].subject).toBe(CODE_SUBJECT);
    const [row] = await rows();
    expect(row.verifiedAt).toBeNull();
    expect(row.workshopTitle).toBe('Lac Craft');
  });

  it('stores nothing and answers 503 when the code cannot be mailed', async () => {
    const w = await ended();
    setMailSenderForTests(null);
    await expect(ask(w.id)).rejects.toMatchObject({ status: 503 });
    expect(await rows()).toHaveLength(0);
  });

  it('turns away a workshop that has not ended, one that does not exist, and a draft', async () => {
    const upcoming = await createWorkshop(event);
    await expect(ask(upcoming.id)).rejects.toMatchObject({ status: 409, message: 'This workshop has not ended yet.' });
    await expect(ask('w999999')).rejects.toMatchObject({ status: 404 });
    const draft = await ended({ status: 'DRAFT' });
    await expect(ask(draft.id)).rejects.toMatchObject({ status: 404 });
  });

  it('treats an online class with no end date as never ended', async () => {
    const w = await ended();
    await getDb().update(W).set({ kind: 'class', endsOn: null }).where(eq(W.id, w.id));
    await expect(ask(w.id)).rejects.toMatchObject({ status: 409 });
  });

  it('checks the fields: a bad phone, links, and an unknown choice are 400', async () => {
    const w = await ended();
    await expect(ask(w.id, { phone: '123' })).rejects.toMatchObject({ status: 400 });
    await expect(ask(w.id, { name: 'see www.spam.com' })).rejects.toMatchObject({ status: 400 });
    await expect(ask(w.id, { message: 'try http://spam.example' })).rejects.toMatchObject({ status: 400 });
    await expect(ask(w.id, { kind: 'maybe' })).rejects.toMatchObject({ status: 400 });
    await expect(ask(w.id, { email: 'nope' })).rejects.toMatchObject({ status: 400 });
    expect(await rows()).toHaveLength(0);
  });
});

describe('confirming the code', () => {
  it('rejects a wrong code, then burns the code after five wrong tries', async () => {
    const w = await ended();
    const { id } = await ask(w.id);
    for (let i = 0; i < 5; i++) await expect(verifyRepeatRequestCode(id, '000000')).rejects.toMatchObject({ status: 400 });
    await expect(verifyRepeatRequestCode(id, lastCode())).rejects.toMatchObject({ status: 429 });
  });

  it('sends the host one email with Reply-To the visitor, and a second confirm sends nothing', async () => {
    const host = await makeSeller('host@x.co', 'Host');
    const w = await ended({ hostId: host.id });
    const { id, justConfirmed, mailState } = await confirmed(w.id);
    expect(justConfirmed).toBe(true);
    expect(mailState).toBe('sent');
    expect(hostMails()).toHaveLength(1);
    expect(hostMails()[0].to).toBe('host@x.co');
    expect(hostMails()[0].replyTo).toBe('maya@example.com');
    const again = await verifyRepeatRequestCode(id, lastCode());
    expect(again.justConfirmed).toBe(false);
    expect(hostMails()).toHaveLength(1);
  });

  it('falls back to the team when the host has no address, and keeps the row when nothing can be sent', async () => {
    const w = await ended();
    const a = await confirmed(w.id);
    expect(a.mailState).toBe('sent_to_team');
    expect(hostMails()).toHaveLength(1);
    const w2 = await ended({ title: 'Second' });
    setMailSenderForTests(async m => { if (m.subject !== CODE_SUBJECT) throw new Error('smtp down'); mails.push(m); });
    const b = await confirmed(w2.id, { email: 'rohan@example.com' });
    expect(b.mailState).toBe('not_sent');
    expect((await rows()).find(r => r.id === b.id)?.verifiedAt).not.toBeNull();
  });

  it('resends a code but not within a minute', async () => {
    const w = await ended();
    const { id } = await ask(w.id);
    await expect(resendRepeatRequestCode(id)).rejects.toMatchObject({ status: 429 });
  });
});

describe('who can see what', () => {
  it('keeps an unconfirmed request out of every list', async () => {
    const w = await ended();
    await ask(w.id);
    expect(await listRepeatRequestsAdmin()).toHaveLength(0);
    expect(await listRepeatRequestsFor(w.id)).toHaveLength(0);
  });

  it('shows the phone to admins only, and puts it in no email', async () => {
    const host = await makeSeller('host@x.co', 'Host');
    const w = await ended({ hostId: host.id });
    await confirmed(w.id);
    const [admin] = await listRepeatRequestsAdmin();
    expect(admin.phone).toBe('9876543210');
    const [forHost] = await listRepeatRequestsFor(w.id);
    expect('phone' in forHost).toBe(false);
    expect(JSON.stringify(mails)).not.toMatch(/9876543210|98765 43210|98765/);
  });

  it('shows a host only their own workshop, with the requests under the bookings', async () => {
    const owner = await makeSeller('owner@x.co', 'Owner');
    const other = await makeSeller('other@x.co', 'Other');
    const w = await ended({ hostId: owner.id });
    await confirmed(w.id);
    expect(await listWorkshopBookings(w.id, { email: 'other@x.co', role: 'seller' })).toBeUndefined();
    const own = await listWorkshopBookings(w.id, { email: 'owner@x.co', role: 'seller' });
    expect(own?.repeatRequests).toHaveLength(1);
    expect('phone' in (own!.repeatRequests[0])).toBe(false);
    expect(other.id).toBeTruthy();
  });

  it('lets an admin close and reopen a request, and a closed one leaves the host list', async () => {
    const w = await ended();
    const { id } = await confirmed(w.id);
    const closed = await setRepeatRequestClosed(id, true);
    expect(closed.closedAt).not.toBeNull();
    expect(await listRepeatRequestsFor(w.id)).toHaveLength(0);
    expect((await setRepeatRequestClosed(id, false)).closedAt).toBeNull();
    expect(await listRepeatRequestsFor(w.id)).toHaveLength(1);
  });
});

describe('limits and repeats', () => {
  it('treats the same confirmed request within a day as already sent', async () => {
    const w = await ended();
    await confirmed(w.id);
    const before = mails.length;
    const again = await ask(w.id);
    expect(again.needsCode).toBe(false);
    expect(mails).toHaveLength(before);
    expect(await rows()).toHaveLength(1);
  });

  it('allows the other choice from the same person', async () => {
    const w = await ended();
    await confirmed(w.id);
    const next = await ask(w.id, { kind: 'next' });
    expect(next.needsCode).toBe(true);
  });

  it('stops a flood on one workshop and a flood from one address', async () => {
    const w = await ended();
    const now = new Date();
    const seed = (email: string, workshopId: string, verified: boolean) => getDb().insert(T).values({ workshopId, workshopTitle: 'x', kind: 'again', name: 'n', email, verifiedAt: verified ? now : null, codeSends: 1, createdAt: now }); // each seeded row has had its one code email
    for (let i = 0; i < 20; i++) await seed(`p${i}@example.com`, w.id, true);
    await expect(ask(w.id, { email: 'new@example.com' })).rejects.toMatchObject({ status: 429 });
    const w2 = await ended({ title: 'Other' });
    for (let i = 0; i < 3; i++) await seed('spam@example.com', `w${900 + i}`, false);
    await expect(ask(w2.id, { email: 'spam@example.com' })).rejects.toMatchObject({ status: 429 });
  });

  it('does not count unconfirmed rows against a workshop', async () => {
    const w = await ended();
    const now = new Date();
    for (let i = 0; i < 25; i++) await getDb().insert(T).values({ workshopId: w.id, workshopTitle: 'x', kind: 'again', name: 'n', email: `u${i}@example.com`, createdAt: now });
    await expect(ask(w.id, { email: 'real@example.com' })).resolves.toMatchObject({ needsCode: true });
  });

  it('drops unconfirmed rows after a day and any row after twelve months', async () => {
    const w = await ended();
    const day = 86_400_000;
    const old = (ms: number) => new Date(Date.now() - ms);
    await getDb().insert(T).values([
      { workshopId: w.id, workshopTitle: 'x', kind: 'again', name: 'a', email: 'a@example.com', createdAt: old(2 * day) },
      { workshopId: w.id, workshopTitle: 'x', kind: 'again', name: 'b', email: 'b@example.com', createdAt: old(400 * day), verifiedAt: old(400 * day) },
      { workshopId: w.id, workshopTitle: 'x', kind: 'again', name: 'c', email: 'c@example.com', createdAt: old(10 * day), verifiedAt: old(10 * day) },
    ]);
    await purgeOldRepeatRequests();
    expect((await rows()).map(r => r.name)).toEqual(['c']);
  });
});

describe('the host email', () => {
  it('keeps a visitor\'s line breaks out of the subject and the one-line fields', async () => {
    const host = await makeSeller('host@x.co', 'Host');
    const w = await ended({ hostId: host.id });
    await confirmed(w.id, { name: 'Asha\r\nBcc: boss', message: 'Hi\nthere' });
    const m = hostMails()[0];
    expect(m.subject).not.toMatch(/[\r\n]/);
    expect(m.text).toContain('Asha Bcc: boss');
    expect(m.text).not.toMatch(/Asha\r?\nBcc/);
  });

  it('says what was asked and that the address was confirmed, and takes no phone', () => {
    const mail = repeatRequestMail({ name: 'Maya Sharma', email: 'maya@example.com', kind: 'next', message: null }, { id: 'w7', title: 'Lac Craft' }, 'https://craftofy.test');
    expect(mail.subject).toBe('Someone asked you when the next “Lac Craft” is');
    expect(mail.text).toContain('When is the next one?');
    expect(mail.text).toContain('confirmed with a one-time code');
    expect(mail.text).toContain('Reply to this email to answer Maya directly');
    expect(mail.text).toContain('https://craftofy.test/dashboard/workshops/w7/bookings');
  });
});

describe('abuse', () => {
  it('counts code tries atomically: parallel wrong codes get at most five 400s, the rest 429, and the right code is then dead', async () => {
    const w = await ended();
    const { id } = await ask(w.id);
    const right = lastCode();
    const wrong = right === '000000' ? '111111' : '000000';
    const results = await Promise.all(Array.from({ length: 10 }, () => verifyRepeatRequestCode(id, wrong).then(() => 0, (e: { status: number }) => e.status)));
    expect(results.filter(s => s === 400)).toHaveLength(5);
    expect(results.filter(s => s === 429)).toHaveLength(5);
    await expect(verifyRepeatRequestCode(id, right)).rejects.toMatchObject({ status: 429 });
  });

  it('a second submit with changed details gets a new code, so the first code cannot confirm the changed request', async () => {
    const w = await ended();
    const { id } = await ask(w.id);
    const first = lastCode();
    const again = await ask(w.id, { message: 'Something else entirely.' });
    expect(again.id).toBe(id);
    expect(mails.filter(m => m.subject === CODE_SUBJECT)).toHaveLength(2);
    const second = lastCode();
    if (first !== second) await expect(verifyRepeatRequestCode(id, first)).rejects.toMatchObject({ status: 400 });
    await verifyRepeatRequestCode(id, second);
    expect((await listRepeatRequestsFor(w.id))[0].message).toBe('Something else entirely.');
  });

  it('a second submit with the same details sends no extra code inside a minute', async () => {
    const w = await ended();
    await ask(w.id);
    await ask(w.id);
    expect(mails.filter(m => m.subject === CODE_SUBJECT)).toHaveLength(1);
  });

  it('counts +tags and Gmail dots as one address, so variants cannot be used to mail one person again and again', async () => {
    const w = await ended();
    await ask(w.id, { email: 'maya.sharma@gmail.com' });
    await ask(w.id, { email: 'mayasharma+a@gmail.com' });
    await ask(w.id, { email: 'm.a.y.a.s.h.a.r.m.a+b@googlemail.com', kind: 'next' });
    await expect(ask(w.id, { email: 'mayasharma+c@gmail.com', kind: 'next' })).rejects.toMatchObject({ status: 429 });
    await expect(ask(w.id, { email: 'someone@example.com' })).resolves.toMatchObject({ needsCode: true }); // other people are unaffected
  });

  it('counts a trailing-dot or upper-case domain as the same mailbox, and refuses a quoted address', async () => {
    const w = await ended();
    await ask(w.id, { email: 'raj@example.com' });
    await ask(w.id, { email: 'raj+1@EXAMPLE.com.' });
    await ask(w.id, { email: 'raj+2@example.com', kind: 'next' });
    await expect(ask(w.id, { email: 'raj+3@example.com.', kind: 'next' })).rejects.toMatchObject({ status: 429 });
    await expect(ask(w.id, { email: '"raj+x"@example.com' })).rejects.toMatchObject({ status: 400 });
  });

  it('refuses addresses that mail libraries read as another address (<a@b.c>1, (1)a@b.c, a@b.c(2), 1,a@b.c)', async () => {
    const w = await ended();
    for (const email of ['<victim@example.com>1', '(1)victim@example.com', 'victim@example.com(2)', '1,victim@example.com', 'a@b.co;c@d.co', 'x@[1.2.3.4]'])
      await expect(ask(w.id, { email }), email).rejects.toMatchObject({ status: 400 });
    expect(await rows()).toHaveLength(0);
    expect(mails).toHaveLength(0);
  });

  it('caps code emails to one address at three a day, resends included, not just requests', async () => {
    const a = await ended(), b = await ended(), c = await ended(), d = await ended();
    const first = await ask(a.id), second = await ask(b.id), third = await ask(c.id);
    await getDb().update(T).set({ codeSentAt: new Date(Date.now() - 10 * 60_000) }); // past the one-minute wait
    for (const r of [first, second, third]) await expect(resendRepeatRequestCode(r.id)).rejects.toMatchObject({ status: 429 });
    await expect(ask(d.id)).rejects.toMatchObject({ status: 429 });
    expect(mails.filter(m => m.subject === CODE_SUBJECT)).toHaveLength(3);
  });

  it('a changed resubmit of a waiting request counts as a code email too', async () => {
    const w = await ended(), x = await ended(), y = await ended();
    await ask(x.id); await ask(y.id);
    await ask(w.id);
    await expect(ask(w.id, { message: 'changed' })).rejects.toMatchObject({ status: 429 });
  });

  it('a code email that fails does not use up one of the sends', async () => {
    const w = await ended();
    const { id } = await ask(w.id);
    await getDb().update(T).set({ codeSentAt: new Date(Date.now() - 10 * 60_000) });
    setMailSenderForTests(async () => { throw new Error('smtp down'); });
    await expect(resendRepeatRequestCode(id)).rejects.toMatchObject({ status: 503 });
    expect((await rows())[0].codeSends).toBe(1);
  });

  it('two confirms at once both succeed and the host is told once', async () => {
    const w = await ended();
    const { id } = await ask(w.id);
    const code = lastCode();
    const results = await Promise.all([verifyRepeatRequestCode(id, code), verifyRepeatRequestCode(id, code)]);
    expect(results.filter(r => r.justConfirmed)).toHaveLength(1);
    expect(hostMails()).toHaveLength(1);
  });
});

describe('the host email, more', () => {
  it('links to the dashboard host when the site has a separate one', () => {
    vi.stubEnv('DASHBOARD_URL', 'https://dash.craftofy.test');
    try {
      expect(repeatRequestMail({ name: 'Maya', email: 'm@e.co', kind: 'again', message: null }, { id: 'w7', title: 'Lac' }).text).toContain('https://dash.craftofy.test/dashboard/workshops/w7/bookings');
    } finally { vi.unstubAllEnvs(); }
  });
  it('indents a visitor message so its lines cannot pass for the real Name and Email lines', () => {
    const t = repeatRequestMail({ name: 'Maya', email: 'maya@example.com', kind: 'again', message: 'hi\nName: Someone Else\nEmail: other@x.com' }, { id: 'w7', title: 'Lac' }, 'https://craftofy.test').text;
    expect(t).not.toMatch(/^Name: Someone Else/m);
    expect(t).not.toMatch(/^Email: other@x\.com/m);
    expect(t).toContain('  Name: Someone Else');
  });
});

describe('host names for the admin tab', () => {
  it('gives the host of each listed workshop, and nothing for none', async () => {
    const w = await ended();
    expect(await listWorkshopHostNames([w.id, 'w999999'])).toEqual({ [w.id]: 'Marwar Lac' });
    expect(await listWorkshopHostNames([])).toEqual({});
  });
});

describe('code expiry', () => {
  afterEach(() => { vi.useRealTimers(); });
  const at = (ms: number) => vi.setSystemTime(new Date(Date.now() + ms));

  it('still accepts the code just before 10 minutes', async () => {
    const w = await ended();
    const { id } = await ask(w.id);
    const code = lastCode();
    vi.useFakeTimers({ toFake: ['Date'] });
    at(9 * 60_000 + 59_000);
    await expect(verifyRepeatRequestCode(id, code)).resolves.toMatchObject({ justConfirmed: true });
  });

  it('refuses the right code after 10 minutes, says it expired, and a new code works', async () => {
    const w = await ended();
    const { id } = await ask(w.id);
    const old = lastCode();
    vi.useFakeTimers({ toFake: ['Date'] });
    at(10 * 60_000 + 1_000);
    await expect(verifyRepeatRequestCode(id, old)).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/expired/i) });
    await resendRepeatRequestCode(id); // the one-minute wait has long passed
    const fresh = lastCode();
    await expect(verifyRepeatRequestCode(id, fresh)).resolves.toMatchObject({ justConfirmed: true });
    expect(hostMails()).toHaveLength(1);
  });

  it('an expired wrong code is still just expired, and the request stays unconfirmed', async () => {
    const w = await ended();
    const { id } = await ask(w.id);
    vi.useFakeTimers({ toFake: ['Date'] });
    at(11 * 60_000);
    await expect(verifyRepeatRequestCode(id, '000000')).rejects.toMatchObject({ status: 400 });
    expect(await listRepeatRequestsFor(w.id)).toHaveLength(0);
  });
});
