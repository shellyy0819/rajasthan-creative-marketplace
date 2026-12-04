import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { eq } from 'drizzle-orm';
import { resolveAccess, resolveRole, upsertUserOnSignIn } from '@/lib/roles';
import { asRole, requireStaff, requireUser, actorOf, roleFor } from '@/lib/authz';
import { adminGate, staffGate } from '@/lib/admin-gate';
import { authOptions } from '@/auth';
import { setDb } from '@/db/client';
import { ROLE_ID, ensureUser, grantRole } from '@/db/people';
import { userRoles, users } from '@/db/schema';
import { changeUserEmail, deleteUser } from '@/lib/users';
import { admin } from './helpers/actors';
import { getTestDb, giveRole, resetTestDb } from './helpers/testdb';

const origAdmins = process.env.ADMIN_EMAILS;
beforeEach(async () => { process.env.ADMIN_EMAILS = 'boss@shop.com'; await resetTestDb(); });
afterEach(() => { process.env.ADMIN_EMAILS = origAdmins; });

describe('resolveAccess (users and roles are many-to-many)', () => {
  it('no row or no roles is a customer; seller row is a seller; admin row is an admin; email is case-insensitive', async () => {
    expect(await resolveAccess('nobody@x.co')).toEqual({ role: 'customer', active: true, gone: true });
    await giveRole('plain@x.co', 'customer');
    expect((await resolveAccess('plain@x.co')).role).toBe('customer');
    await giveRole('s@x.co', 'seller');
    await giveRole('a@x.co', 'admin');
    expect((await resolveAccess('S@X.co')).role).toBe('seller');
    expect((await resolveAccess('A@x.CO')).role).toBe('admin');
  });
  it('a user holding both roles resolves to the highest (admin)', async () => {
    const u = await giveRole('both@x.co', 'seller');
    await grantRole(await getTestDb(), u.id, 'admin');
    expect((await resolveAccess('both@x.co')).role).toBe('admin');
  });
  it('ADMIN_EMAILS is the bootstrap admin even with no row, and cannot be deactivated away', async () => {
    expect(await resolveAccess('Boss@Shop.com')).toEqual({ role: 'admin', active: true });
    const u = await ensureUser(await getTestDb(), 'boss@shop.com');
    await (await getTestDb()).update(users).set({ active: false }).where(eq(users.id, u.id));
    expect(await resolveAccess('boss@shop.com')).toEqual({ role: 'admin', active: true });
  });
  it('a deactivated user is a customer with active=false, whatever roles they hold', async () => {
    const u = await giveRole('s@x.co', 'seller');
    await (await getTestDb()).update(users).set({ active: false }).where(eq(users.id, u.id));
    expect(await resolveAccess('s@x.co')).toEqual({ role: 'customer', active: false, id: u.id, createdAt: expect.any(Date) });
  });
  it('role changes apply on the very next lookup', async () => {
    const u = await giveRole('s@x.co', 'seller');
    expect(await resolveRole('s@x.co')).toBe('seller');
    await (await getTestDb()).delete(userRoles).where(eq(userRoles.userId, u.id));
    expect(await resolveRole('s@x.co')).toBe('customer');
  });
  it('fails closed to customer when the database errors; env admin never needs the DB', async () => {
    setDb({ select() { throw new Error('db down'); } } as never);
    expect((await resolveAccess('s@x.co')).role).toBe('customer');
    expect((await resolveAccess('boss@shop.com')).role).toBe('admin');
  });
});

describe('upsertUserOnSignIn', () => {
  it('creates a role-less customer with name and Google id, and is idempotent', async () => {
    expect(await upsertUserOnSignIn({ email: 'New@X.co', name: 'New Person', sub: 'g-1' })).toEqual({ active: true });
    await upsertUserOnSignIn({ email: 'new@x.co', name: 'New Person', sub: 'g-1' });
    const db = await getTestDb();
    const rows = await db.select().from(users).where(eq(users.email, 'new@x.co'));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: 'New Person', googleSub: 'g-1', active: true });
    expect(await db.select().from(userRoles).where(eq(userRoles.userId, rows[0].id))).toHaveLength(0);
  });
  it('fills google_sub once (never overwritten) and refreshes the name; an admin-pre-created user keeps their roles', async () => {
    const pre = await giveRole('pre@x.co', 'seller');
    await upsertUserOnSignIn({ email: 'PRE@x.co', name: 'Pre Seller', sub: 'g-A' });
    await upsertUserOnSignIn({ email: 'pre@x.co', name: 'Renamed', sub: 'g-B' });
    const [row] = await (await getTestDb()).select().from(users).where(eq(users.id, pre.id));
    expect(row).toMatchObject({ googleSub: 'g-A', name: 'Renamed' });
    expect((await resolveAccess('pre@x.co')).role).toBe('seller');
  });
  it('bootstrap admins get an admin row; deactivated users are reported inactive', async () => {
    await upsertUserOnSignIn({ email: 'boss@shop.com', name: 'Boss', sub: 'g-0' });
    const db = await getTestDb();
    const [u] = await db.select().from(users).where(eq(users.email, 'boss@shop.com'));
    expect((await db.select().from(userRoles).where(eq(userRoles.userId, u.id))).map(r => r.roleId)).toEqual([ROLE_ID.admin]);
    const x = await giveRole('off@x.co', 'customer');
    await db.update(users).set({ active: false }).where(eq(users.id, x.id));
    expect(await upsertUserOnSignIn({ email: 'off@x.co', name: 'Off', sub: 'g-9' })).toEqual({ active: false });
  });
});

describe('sign-in edge cases', () => {
  it('a deactivated bootstrap admin row never blocks sign-in', async () => {
    const u = await giveRole('boss@shop.com', 'admin');
    await (await getTestDb()).update(users).set({ active: false }).where(eq(users.id, u.id));
    expect(await upsertUserOnSignIn({ email: 'boss@shop.com', name: 'Boss', sub: 'g-boss' })).toEqual({ active: true });
    const [row] = await (await getTestDb()).select().from(users).where(eq(users.id, u.id));
    expect(row.active).toBe(true); // reactivated so the guards and the UI agree
  });
  it('a Google id already attached to another row (changed email) does not block sign-in', async () => {
    await upsertUserOnSignIn({ email: 'old@x.co', name: 'Old', sub: 'g-same' });
    await expect(upsertUserOnSignIn({ email: 'new@x.co', name: 'New', sub: 'g-same' })).resolves.toEqual({ active: true });
    const rows = await (await getTestDb()).select().from(users).where(eq(users.email, 'new@x.co'));
    expect(rows).toHaveLength(1);
    expect(rows[0].googleSub).toBeNull();
  });
});

describe('NextAuth callbacks', () => {
  it('signIn: only verified Google emails; creates the user; refuses deactivated users; fails closed on DB errors', async () => {
    const signIn = authOptions.callbacks!.signIn!;
    const ok = { account: { provider: 'google', providerAccountId: 'acc-1' }, profile: { email: 'v@x.co', email_verified: true, name: 'V', sub: 'sub-1' } } as never;
    expect(await signIn(ok)).toBe(true);
    expect(await signIn({ ...(ok as object), profile: { email: 'v@x.co', email_verified: false } } as never)).toBe(false);
    expect(await signIn({ ...(ok as object), account: { provider: 'github' } } as never)).toBe(false);
    expect(await signIn({ ...(ok as object), profile: { email_verified: true } } as never)).toBe(false);
    const [u] = await (await getTestDb()).select().from(users).where(eq(users.email, 'v@x.co'));
    await (await getTestDb()).update(users).set({ active: false }).where(eq(users.id, u.id));
    expect(await signIn(ok)).toBe(false);
    setDb({ transaction() { throw new Error('db down'); } } as never);
    expect(await signIn({ ...(ok as object), profile: { email: 'z@x.co', email_verified: true } } as never)).toBe(false);
  });
  it('jwt puts the resolved role and active flag in the token; session exposes only known roles', async () => {
    await giveRole('seller@x.co', 'seller');
    const t = await authOptions.callbacks!.jwt!({ token: { email: 'seller@x.co' } } as never);
    expect(t).toMatchObject({ role: 'seller', active: true });
    const s = await authOptions.callbacks!.session!({ session: { user: { email: 'x' } }, token: { role: 'god', active: false } } as never);
    expect((s as { user: { role: string; active: boolean } }).user).toMatchObject({ role: 'customer', active: false });
  });
});

describe('a changed email ends the session', () => {
  it('after the email is edited, the old email is gone: jwt flags the token and session drops the user and sets revoked', async () => {
    const u = await giveRole('old@x.co', 'seller');
    const jwt = authOptions.callbacks!.jwt!, session = authOptions.callbacks!.session!;
    expect(await jwt({ token: { email: 'old@x.co' } } as never)).toMatchObject({ role: 'seller', gone: false });
    await (await getTestDb()).update(users).set({ email: 'new@x.co' }).where(eq(users.id, u.id));
    const t = await jwt({ token: { email: 'old@x.co' } } as never);
    expect(t).toMatchObject({ gone: true });
    const s = (await session({ session: { user: { email: 'old@x.co' } }, token: t } as never)) as { revoked?: boolean; user?: unknown };
    expect(s.revoked).toBe(true);
    expect(s.user).toBeUndefined();
    // The same person signing in with the new email lands on the same row and keeps the role.
    expect(await jwt({ token: { email: 'new@x.co' } } as never)).toMatchObject({ role: 'seller', gone: false });
  });
  it('a deactivated account is flagged revoked too, so the browser signs out instead of staying on the "deactivated" page', async () => {
    const u = await giveRole('off@x.co', 'seller');
    const jwt = authOptions.callbacks!.jwt!, session = authOptions.callbacks!.session!;
    const live = await jwt({ token: { email: 'off@x.co' } } as never);
    expect(((await session({ session: { user: { email: 'off@x.co' } }, token: live } as never)) as { revoked?: boolean }).revoked).toBeUndefined();
    await (await getTestDb()).update(users).set({ active: false }).where(eq(users.id, u.id));
    const t = await jwt({ token: { email: 'off@x.co' } } as never);
    const s = (await session({ session: { user: { email: 'off@x.co' } }, token: t } as never)) as { revoked?: boolean; user?: { active?: boolean } };
    expect(s.revoked).toBe(true);
    expect(s.user?.active).toBe(false); // server gates still see a deactivated user and answer 403
  });
  it('a database error does not end anyone\'s session', async () => {
    setDb({ select() { throw new Error('db down'); } } as never);
    expect(await resolveAccess('s@x.co')).toEqual({ role: 'customer', active: true });
  });
  it('the bootstrap admin is never flagged gone, even with no row', async () => {
    expect(await resolveAccess('boss@shop.com')).toEqual({ role: 'admin', active: true });
  });
});

describe('a session is tied to the account id', () => {
  const jwt = (token: object) => authOptions.callbacks!.jwt!({ token } as never) as Promise<{ uid?: string; gone?: boolean; role?: string }>;
  beforeEach(async () => { process.env.ADMIN_EMAILS = ''; await giveRole(admin.email, 'admin'); });

  it('a session records the user id the first time it is read', async () => {
    const u = await giveRole('first@x.co', 'seller');
    expect(await jwt({ email: 'first@x.co' })).toMatchObject({ uid: u.id, gone: false, role: 'seller' });
  });
  it('an old session with no uid keeps working by email and adopts the id; later reads keep it', async () => {
    const u = await giveRole('old@x.co', 'customer');
    const issued = Math.floor(Date.now() / 1000) + 5; // a cookie issued after the account existed
    const t = await jwt({ email: 'old@x.co', iat: issued });
    expect(t).toMatchObject({ gone: false, uid: u.id });
    expect(await jwt(t)).toMatchObject({ gone: false, uid: u.id });
  });
  it('an old session with no uid that predates the account row is gone, and stays gone when its cookie is re-issued', async () => {
    // A cookie from before this deploy for an address that was freed and then taken by someone else: it must not adopt the new owner.
    const old = await giveRole('stale@x.co', 'seller');
    const cookieIssued = Math.floor(Date.now() / 1000) - 3600;
    await deleteUser(old.id, admin.email);
    await upsertUserOnSignIn({ email: 'stale@x.co', name: 'New Owner', sub: 'g-stale' });
    const first = await jwt({ email: 'stale@x.co', iat: cookieIssued });
    expect(first).toMatchObject({ gone: true });
    // next-auth re-issues the cookie with a fresh issue time on the session read; that must not let it adopt the account now.
    const reissued = await jwt({ ...first, iat: Math.floor(Date.now() / 1000) + 5 });
    expect(reissued).toMatchObject({ gone: true });
    // the new owner's own session (a fresh sign-in has no issue time yet) is fine
    const [fresh] = await (await getTestDb()).select().from(users).where(eq(users.email, 'stale@x.co'));
    expect(await jwt({ email: 'stale@x.co' })).toMatchObject({ gone: false, uid: fresh.id });
  });
  it('a session whose email now belongs to a DIFFERENT account is gone (deleted, then the address is reused)', async () => {
    const old = await giveRole('reuse@x.co', 'seller');
    const oldToken = await jwt({ email: 'reuse@x.co' });
    await deleteUser(old.id, admin.email);
    await upsertUserOnSignIn({ email: 'reuse@x.co', name: 'New Owner', sub: 'g-new' });
    const [fresh] = await (await getTestDb()).select().from(users).where(eq(users.email, 'reuse@x.co'));
    expect(fresh.id).not.toBe(old.id);
    expect(await jwt({ email: 'reuse@x.co', uid: old.id })).toMatchObject({ gone: true });
    expect(await jwt(oldToken)).toMatchObject({ gone: true });
    expect(await jwt({ email: 'reuse@x.co', uid: fresh.id })).toMatchObject({ gone: false });
    expect(await jwt({ email: 'reuse@x.co' })).toMatchObject({ gone: false, uid: fresh.id });
  });
  it('a session whose email was freed by an email change and taken by someone else is gone', async () => {
    const old = await giveRole('mover@x.co', 'seller');
    await changeUserEmail(old.id, { email: 'moved@x.co' }, admin.email);
    await upsertUserOnSignIn({ email: 'mover@x.co', name: 'Other', sub: 'g-other' });
    expect(await jwt({ email: 'mover@x.co', uid: old.id })).toMatchObject({ gone: true });
  });
  it('an email change ends the old session; the new email with the same uid is fine', async () => {
    const u = await giveRole('before@x.co', 'seller');
    await changeUserEmail(u.id, { email: 'after@x.co' }, admin.email);
    expect(await jwt({ email: 'before@x.co', uid: u.id })).toMatchObject({ gone: true });
    expect(await jwt({ email: 'after@x.co', uid: u.id })).toMatchObject({ gone: false, role: 'seller', uid: u.id });
  });
  it('a database error does not end a session or change its uid', async () => {
    setDb({ select() { throw new Error('db down'); } } as never);
    const t = await jwt({ email: 'x@x.co', uid: 'some-id' });
    expect(t).toMatchObject({ gone: false, role: 'customer', uid: 'some-id' });
  });
  it('a bootstrap admin has no row id, so no uid check applies', async () => {
    process.env.ADMIN_EMAILS = 'boss@shop.com';
    expect(await jwt({ email: 'boss@shop.com', uid: 'stale-id' })).toMatchObject({ gone: false, role: 'admin', uid: 'stale-id' });
  });
});

describe('authz helpers and gates', () => {
  it('asRole accepts only the three roles', () => {
    expect([asRole('admin'), asRole('seller'), asRole('customer'), asRole('SELLER'), asRole(undefined), asRole({})]).toEqual(['admin', 'seller', 'customer', 'customer', 'customer', 'customer']);
  });
  it('requireUser rejects deactivated sessions with 403', () => {
    expect(() => requireUser({ user: { email: 'a@x.co', role: 'seller', active: false } })).toThrowError(expect.objectContaining({ status: 403, message: 'Account is deactivated.' }));
  });
  it('requireStaff: 401 anonymous, 403 customer, ok for seller/admin; actorOf keeps email and role', () => {
    expect(() => requireStaff(null)).toThrowError(expect.objectContaining({ status: 401 }));
    expect(() => requireStaff({ user: { email: 'c@x.co', role: 'customer' } })).toThrowError(expect.objectContaining({ status: 403, message: 'Seller or admin access required.' }));
    expect(requireStaff({ user: { email: 's@x.co', role: 'seller' } }).role).toBe('seller');
    expect(actorOf(requireStaff({ user: { email: 'a@x.co', role: 'admin' } }))).toEqual({ email: 'a@x.co', role: 'admin' });
  });
  it('roleFor only knows env admins', () => {
    expect(roleFor('A@x.co', 'a@x.co')).toBe('admin');
    expect(roleFor('b@x.co', 'a@x.co')).toBe('customer');
  });
  it('staffGate/adminGate: signin / forbidden / ok, and deactivated sessions are forbidden', () => {
    expect(staffGate(null)).toBe('signin');
    expect(staffGate({ user: { email: 'c@x.co', role: 'customer' } })).toBe('forbidden');
    expect(staffGate({ user: { email: 's@x.co', role: 'seller' } })).toBe('ok');
    expect(staffGate({ user: { email: 'a@x.co', role: 'admin' } })).toBe('ok');
    expect(staffGate({ user: { email: 's@x.co', role: 'seller', active: false } })).toBe('forbidden');
    expect(adminGate({ user: { email: 's@x.co', role: 'seller' } })).toBe('forbidden');
    expect(adminGate({ user: { email: 'a@x.co', role: 'admin', active: false } })).toBe('forbidden');
  });
});
