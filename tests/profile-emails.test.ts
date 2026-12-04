import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { ROLE_ID } from '@/db/people';
import { emailChangeRequests, sellerProfiles, userRoles, users } from '@/db/schema';
import { setMailSenderForTests, type Mail } from '@/lib/mailer';
import { confirmEmailChange, requestEmailChange } from '@/lib/profile-emails';
import { MAX_CODE_SENDS, MAX_CODE_TRIES, CODE_TTL_MS, RESEND_AFTER_MS } from '@/lib/workshop-requests';
import { OTP_FROM } from '@/lib/site';
import { getTestDb, resetTestDb } from './helpers/testdb';

process.env.NEXTAUTH_SECRET = 'test-secret';
let sent: Mail[] = [];
let sellerId = '', otherId = '';
const lastCode = () => /is (\d{6})\./.exec(sent.at(-1)?.text ?? '')?.[1] ?? '';
const wrong = () => (lastCode() === '000000' ? '111111' : '000000');

async function makeSeller(email: string, publicEmail: string | null = email): Promise<string> {
  const db = await getTestDb();
  const [u] = await db.insert(users).values({ email, name: 'Meera' }).returning({ id: users.id });
  await db.insert(userRoles).values({ userId: u.id, roleId: ROLE_ID.seller });
  await db.insert(sellerProfiles).values({ userId: u.id, displayName: 'Meera Pottery', publicEmail, onboardedAt: new Date() });
  return u.id;
}
const profileRow = async (id: string) => (await (await getTestDb()).select().from(sellerProfiles).where(eq(sellerProfiles.userId, id)))[0];

beforeEach(async () => {
  vi.useRealTimers();
  await resetTestDb(); sent = [];
  setMailSenderForTests(async m => { sent.push(m); });
  sellerId = await makeSeller('meera@gmail.com');
  otherId = await makeSeller('other@gmail.com');
});
afterEach(() => { vi.useRealTimers(); setMailSenderForTests(null); });

describe('requestEmailChange', () => {
  it('mails a 6-digit code to the NEW address from the no-reply sender, and changes nothing yet', async () => {
    const r = await requestEmailChange(sellerId, 'public', { email: ' Shop@Meera.in ' });
    expect(r).toEqual({ sentTo: 'shop@meera.in' });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: 'shop@meera.in', from: OTP_FROM });
    expect(lastCode()).toMatch(/^\d{6}$/);
    expect(sent[0].text).toMatch(/10 minutes/);
    expect((await profileRow(sellerId)).publicEmail).toBe('meera@gmail.com');
  });
  it('stores only a hash of the code', async () => {
    await requestEmailChange(sellerId, 'private', { email: 'me@home.in' });
    const [row] = await (await getTestDb()).select().from(emailChangeRequests);
    expect(row.codeHash).not.toContain(lastCode());
    expect(JSON.stringify(row)).not.toContain(lastCode());
  });
  it('rejects a bad email, an unknown kind, the address already set, and a user with no profile', async () => {
    await expect(requestEmailChange(sellerId, 'public', { email: 'nope' })).rejects.toMatchObject({ status: 400 });
    await expect(requestEmailChange(sellerId, 'public', {})).rejects.toMatchObject({ status: 400 });
    await expect(requestEmailChange(sellerId, 'account', { email: 'a@b.co' })).rejects.toMatchObject({ status: 400 });
    await expect(requestEmailChange(sellerId, 'public', { email: 'MEERA@gmail.com' })).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/already/) });
    const db = await getTestDb();
    const [lone] = await db.insert(users).values({ email: 'lone@gmail.com', name: 'Lone' }).returning({ id: users.id });
    await expect(requestEmailChange(lone.id, 'public', { email: 'x@y.co' })).rejects.toMatchObject({ status: 404 });
    expect(sent).toHaveLength(0);
  });
  it('is a 503 and leaves no pending code when email is not set up or the send fails', async () => {
    setMailSenderForTests(async () => { throw new Error('boom'); });
    await expect(requestEmailChange(sellerId, 'public', { email: 'a@b.co' })).rejects.toMatchObject({ status: 503 });
    expect(await (await getTestDb()).select().from(emailChangeRequests)).toHaveLength(0);
  });
  it('allows one email a minute, and at most five per pending change', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-04T10:00:00Z'));
    await requestEmailChange(sellerId, 'public', { email: 'a@b.co' });
    await expect(requestEmailChange(sellerId, 'public', { email: 'a@b.co' })).rejects.toMatchObject({ status: 429, message: expect.stringMatching(/minute/) });
    for (let i = 1; i < MAX_CODE_SENDS; i++) { vi.setSystemTime(Date.now() + RESEND_AFTER_MS + 1); await requestEmailChange(sellerId, 'public', { email: 'a@b.co' }); }
    vi.setSystemTime(Date.now() + RESEND_AFTER_MS + 1);
    await expect(requestEmailChange(sellerId, 'public', { email: 'a@b.co' })).rejects.toMatchObject({ status: 429, message: expect.stringMatching(/Too many/) });
    expect(sent).toHaveLength(MAX_CODE_SENDS);
  });
  it('the cap of five lifts an hour after the last email, so a seller is never locked out for good', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-04T10:00:00Z'));
    for (let i = 0; i < MAX_CODE_SENDS; i++) { await requestEmailChange(sellerId, 'public', { email: 'a@b.co' }); vi.setSystemTime(Date.now() + RESEND_AFTER_MS + 1); }
    await expect(requestEmailChange(sellerId, 'public', { email: 'a@b.co' })).rejects.toMatchObject({ status: 429 });
    vi.setSystemTime(Date.now() + 60 * 60_000);
    await requestEmailChange(sellerId, 'public', { email: 'a@b.co' });
    expect(sent).toHaveLength(MAX_CODE_SENDS + 1);
    const [row] = await (await getTestDb()).select().from(emailChangeRequests);
    expect(row.codeSends).toBe(1); // a fresh count for the new hour
  });
  it('a different address does not dodge the minute, and a new address makes the old code useless', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-04T10:00:00Z'));
    await requestEmailChange(sellerId, 'public', { email: 'a@b.co' });
    const first = lastCode();
    await expect(requestEmailChange(sellerId, 'public', { email: 'c@d.co' })).rejects.toMatchObject({ status: 429 });
    vi.setSystemTime(Date.now() + RESEND_AFTER_MS + 1);
    await requestEmailChange(sellerId, 'public', { email: 'c@d.co' });
    expect(sent.at(-1)?.to).toBe('c@d.co');
    if (first !== lastCode()) await expect(confirmEmailChange(sellerId, 'public', { code: first })).rejects.toMatchObject({ status: 400 });
    expect((await profileRow(sellerId)).publicEmail).toBe('meera@gmail.com');
  });
});

describe('confirmEmailChange', () => {
  it('sets the public email once the right code arrives, and removes the pending change', async () => {
    await requestEmailChange(sellerId, 'public', { email: 'shop@meera.in' });
    const p = await confirmEmailChange(sellerId, 'public', { code: ` ${lastCode()} ` });
    expect(p.publicEmail).toBe('shop@meera.in');
    expect((await profileRow(sellerId)).publicEmail).toBe('shop@meera.in');
    expect(await (await getTestDb()).select().from(emailChangeRequests)).toHaveLength(0);
    await expect(confirmEmailChange(sellerId, 'public', { code: lastCode() })).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/new code/) });
  });
  it('sets the private email without touching the public one', async () => {
    await requestEmailChange(sellerId, 'private', { email: 'home@meera.in' });
    const p = await confirmEmailChange(sellerId, 'private', { code: lastCode() });
    expect(p.privateEmail).toBe('home@meera.in');
    expect(p.publicEmail).toBe('meera@gmail.com');
    expect((await profileRow(sellerId)).privateEmail).toBe('home@meera.in');
  });
  it('a code for one kind does not confirm the other', async () => {
    await requestEmailChange(sellerId, 'public', { email: 'shop@meera.in' });
    await expect(confirmEmailChange(sellerId, 'private', { code: lastCode() })).rejects.toMatchObject({ status: 400 });
  });
  it('a code sent for one seller does not work for another', async () => {
    await requestEmailChange(sellerId, 'public', { email: 'shop@meera.in' });
    await requestEmailChange(otherId, 'public', { email: 'shop@other.in' });
    const otherCode = lastCode();
    await expect(confirmEmailChange(sellerId, 'public', { code: otherCode })).rejects.toMatchObject({ status: 400 });
    expect((await profileRow(sellerId)).publicEmail).toBe('meera@gmail.com');
  });
  it('a wrong code is refused, and five wrong tries burn the code', async () => {
    await requestEmailChange(sellerId, 'public', { email: 'shop@meera.in' });
    const good = lastCode();
    for (let i = 0; i < MAX_CODE_TRIES; i++) await expect(confirmEmailChange(sellerId, 'public', { code: wrong() })).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/not right/) });
    await expect(confirmEmailChange(sellerId, 'public', { code: good })).rejects.toMatchObject({ status: 429 });
    expect((await profileRow(sellerId)).publicEmail).toBe('meera@gmail.com');
  });
  it('an expired code is refused', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-04T10:00:00Z'));
    await requestEmailChange(sellerId, 'public', { email: 'shop@meera.in' });
    vi.setSystemTime(Date.now() + CODE_TTL_MS + 1000);
    await expect(confirmEmailChange(sellerId, 'public', { code: lastCode() })).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/expired/) });
  });
  it('rejects a code that is not 6 digits', async () => {
    await requestEmailChange(sellerId, 'public', { email: 'shop@meera.in' });
    for (const code of ['12345', 'abcdef', '', undefined, 123456]) await expect(confirmEmailChange(sellerId, 'public', { code })).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/6 digits/) });
  });
  it('only one of two simultaneous confirmations succeeds', async () => {
    await requestEmailChange(sellerId, 'public', { email: 'shop@meera.in' });
    const code = lastCode();
    const results = await Promise.allSettled([confirmEmailChange(sellerId, 'public', { code }), confirmEmailChange(sellerId, 'public', { code })]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
  });
});
