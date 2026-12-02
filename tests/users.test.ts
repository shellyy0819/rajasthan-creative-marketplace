import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { changeUserEmail, createUser, deleteUser, getProfileByEmail, getUserImpact, getProfileById, listUsers, saveProfile, updateUser } from '@/lib/users';
import { createProduct, createWorkshop } from '@/lib/admin';
import { createBooking, createOrder } from '@/lib/orders';
import { resolveRole } from '@/lib/roles';
import { bookings, orders, products, sellerProfiles, userArchive, userRoles, users, workshops } from '@/db/schema';
import { tombstoneEmail } from '@/db/people';
import { admin } from './helpers/actors';
import { getTestDb, giveRole, makeSeller, resetTestDb } from './helpers/testdb';
import { cityRef } from './helpers/cities';
import { categories } from '@/db/schema';

const origAdmins = process.env.ADMIN_EMAILS;
beforeEach(async () => { process.env.ADMIN_EMAILS = ''; await resetTestDb(); await giveRole(admin.email, 'admin'); });
afterEach(() => { process.env.ADMIN_EMAILS = origAdmins; });
const base = { name: 'N', category: 'Pottery', cityRef: cityRef('Jaipur'), pricePaise: 1, description: 'D', stock: 1 };
const byEmail = async (email: string) => (await listUsers()).find(u => u.email === email)!;

describe('createUser', () => {
  it('creates a user with roles (many-to-many), lower-cased email, a seller profile for sellers; role applies at once', async () => {
    const u = await createUser({ email: '  New.Seller@X.co ', name: 'New Seller', roles: ['seller'] }, admin.email);
    expect(u).toMatchObject({ email: 'new.seller@x.co', name: 'New Seller', active: true, roles: ['seller'], products: 0 });
    expect(await resolveRole('NEW.seller@x.co')).toBe('seller');
    expect((await getProfileByEmail('new.seller@x.co')).displayName).toBe('New Seller');
    const both = await createUser({ email: 'both@x.co', roles: ['seller', 'admin', 'seller'] }, admin.email);
    expect(both.roles).toEqual(['admin', 'seller']);
    expect(await resolveRole('both@x.co')).toBe('admin');
  });
  it('a user can be created with no roles (a plain customer) and the name defaults from the email', async () => {
    expect(await createUser({ email: 'buyer@x.co' }, admin.email)).toMatchObject({ name: 'buyer', roles: [] });
  });
  it('rejects bad input, unknown roles, and duplicates (409, case-insensitive)', async () => {
    for (const email of ['', 'nope', 'a@b', 'a b@c.co', 'x'.repeat(260) + '@x.co', 5, null]) await expect(createUser({ email }, admin.email)).rejects.toMatchObject({ status: 400 });
    for (const roles of [['customer'], ['root'], 'seller', [1]]) await expect(createUser({ email: 'r@x.co', roles }, admin.email)).rejects.toMatchObject({ status: 400 });
    await expect(createUser(null, admin.email)).rejects.toMatchObject({ status: 400 });
    await createUser({ email: 'dup@x.co' }, admin.email);
    await expect(createUser({ email: 'DUP@x.co' }, admin.email)).rejects.toMatchObject({ status: 409, message: 'User already exists.' });
  });
});

describe('updateUser', () => {
  it('replaces the role set (many-to-many), records who assigned it, and keeps the seller profile', async () => {
    const u = await createUser({ email: 's@x.co', roles: ['seller'] }, admin.email);
    const both = await updateUser(u.id, { roles: ['seller', 'admin'] }, admin.email);
    expect(both.roles).toEqual(['admin', 'seller']);
    const db = await getTestDb();
    const rows = await db.select().from(userRoles).where(eq(userRoles.userId, u.id));
    expect(rows).toHaveLength(2);
    expect(rows.every(r => r.assignedBy)).toBe(true);
    expect((await updateUser(u.id, { roles: [] }, admin.email)).roles).toEqual([]);
    expect(await resolveRole('s@x.co')).toBe('customer');
    expect(await db.select().from(sellerProfiles).where(eq(sellerProfiles.userId, u.id))).toHaveLength(1);
  });
  it('activates/deactivates and renames; unknown id is 404; bad types are 400', async () => {
    const u = await createUser({ email: 's@x.co', roles: ['seller'] }, admin.email);
    expect(await updateUser(u.id, { active: false, name: 'Renamed' }, admin.email)).toMatchObject({ active: false, name: 'Renamed' });
    expect((await updateUser(u.id, { active: true }, admin.email)).active).toBe(true);
    await expect(updateUser(u.id, { active: 'no' }, admin.email)).rejects.toMatchObject({ status: 400 });
    await expect(updateUser('00000000-0000-0000-0000-000000000000', { active: false }, admin.email)).rejects.toMatchObject({ status: 404 });
  });
  it('an admin cannot deactivate themselves or drop their own admin role', async () => {
    const me = await byEmail(admin.email);
    await expect(updateUser(me.id, { active: false }, admin.email)).rejects.toMatchObject({ status: 409 });
    await expect(updateUser(me.id, { roles: ['seller'] }, admin.email)).rejects.toMatchObject({ status: 409 });
    expect((await updateUser(me.id, { roles: ['admin', 'seller'] }, admin.email)).roles).toEqual(['admin', 'seller']);
  });
  it('the last active admin cannot be demoted or deactivated by another admin (no ADMIN_EMAILS fallback)', async () => {
    const other = await createUser({ email: 'second@x.co', roles: ['admin'] }, admin.email);
    const me = await byEmail(admin.email);
    await updateUser(other.id, { active: false }, admin.email); // `me` is still an admin
    await expect(updateUser(other.id, { roles: [] }, me.email)).resolves.toBeDefined(); // already inactive: does not lower the active count
    await updateUser(other.id, { active: true, roles: ['admin'] }, admin.email);
    await updateUser(me.id, {}, other.email); // no-op is fine
    await expect(updateUser(me.id, { active: false }, other.email)).resolves.toBeDefined(); // `other` remains active admin
    await expect(updateUser(other.id, { active: false }, me.email)).rejects.toMatchObject({ status: 409, message: 'At least one active admin is required.' });
  });
  it('bootstrap ADMIN_EMAILS admins count as admins for the last-admin rule', async () => {
    process.env.ADMIN_EMAILS = 'env@x.co';
    const me = await byEmail(admin.email);
    const other = await createUser({ email: 'second@x.co', roles: ['admin'] }, 'env@x.co');
    expect((await updateUser(me.id, { active: false }, other.email)).active).toBe(false); // env admin keeps the system administered
  });
});

describe('deleteUser (a soft delete: the account is backed up, hidden and its email freed)', () => {
  const ws = (hostId: string, status: 'APPROVED' | 'DRAFT') => ({ title: 'T', type: 'FREE', pricePaise: 0, cityRef: cityRef('Jaipur'), venue: 'V', date: '2099-12-01', time: '10:00', seats: 5, host: 'H', hostId, description: 'D', status });
  const rowOf = async (id: string) => (await (await getTestDb()).select().from(users).where(eq(users.id, id)))[0];

  it('soft delete keeps the row: deleted_at set, active false, google_sub null, email is tombstoneEmail(id), roles and seller profile still there; listUsers no longer shows it', async () => {
    const u = await createUser({ email: 's@x.co', roles: ['seller'] }, admin.email);
    const db = await getTestDb();
    await db.update(users).set({ googleSub: 'g-123' }).where(eq(users.id, u.id));
    await deleteUser(u.id, admin.email);
    const row = await rowOf(u.id);
    expect(row.deletedAt).toBeInstanceOf(Date);
    expect(row).toMatchObject({ active: false, googleSub: null, email: tombstoneEmail(u.id) });
    expect(tombstoneEmail(u.id)).toBe(`deleted+${u.id}@deleted.invalid`);
    expect(await db.select().from(userRoles).where(eq(userRoles.userId, u.id))).toHaveLength(1);
    expect(await db.select().from(sellerProfiles).where(eq(sellerProfiles.userId, u.id))).toHaveLength(1);
    expect((await listUsers()).some(x => x.id === u.id)).toBe(false);
  });

  it("a 'deleted' archive row holds the ORIGINAL email, the Google id and the snapshot", async () => {
    const s = await makeSeller('s@x.co', 'S');
    const db = await getTestDb();
    await db.update(users).set({ googleSub: 'g-123' }).where(eq(users.id, s.id));
    const me = await byEmail(admin.email);
    await deleteUser(s.id, admin.email);
    const rows = await db.select().from(userArchive).where(eq(userArchive.userId, s.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: s.id, email: 's@x.co', googleSub: 'g-123', reason: 'deleted', archivedBy: me.id });
    const snap = rows[0].snapshot as Record<string, any>;
    expect(snap.user).toMatchObject({ id: s.id, email: 's@x.co', googleSub: 'g-123', active: true, deletedAt: null });
    expect(snap.roles).toHaveLength(1);
    expect(snap.sellerProfile).toMatchObject({ userId: s.id, displayName: 'S' });
  });

  it('works for a seller who owns products, workshops, orders and bookings; APPROVED products and workshops become ARCHIVED, DRAFT ones stay DRAFT, orders and bookings are untouched', async () => {
    const s = await makeSeller('s@x.co', 'S');
    const db = await getTestDb();
    const live = await createProduct(base, s.actor);
    const draft = await createProduct(base, s.actor);
    await db.update(products).set({ status: 'APPROVED' }).where(eq(products.id, live.id));
    const wLive = await createWorkshop(ws(s.id, 'APPROVED'));
    const wDraft = await createWorkshop(ws(s.id, 'DRAFT'));
    await createOrder({ items: [{ productId: live.id, quantity: 1 }] }, 's@x.co');
    await createBooking({ workshopId: wLive.id }, 's@x.co');
    await deleteUser(s.id, admin.email);
    const status = async (t: typeof products | typeof workshops, id: string) => (await db.select({ status: t.status }).from(t).where(eq(t.id, id)))[0].status;
    expect(await status(products, live.id)).toBe('ARCHIVED');
    expect(await status(products, draft.id)).toBe('DRAFT');
    expect(await status(workshops, wLive.id)).toBe('ARCHIVED');
    expect(await status(workshops, wDraft.id)).toBe('DRAFT');
    expect(await db.select().from(orders).where(eq(orders.userId, s.id))).toHaveLength(1);
    expect(await db.select().from(bookings).where(eq(bookings.userId, s.id))).toHaveLength(1);
    // the backup was taken before the statuses changed
    const [arch] = await db.select().from(userArchive).where(eq(userArchive.userId, s.id));
    const snap = arch.snapshot as Record<string, any>;
    expect(snap.products).toEqual(expect.arrayContaining([{ id: live.id, status: 'APPROVED' }, { id: draft.id, status: 'DRAFT' }]));
    expect(snap.workshops).toEqual(expect.arrayContaining([{ id: wLive.id, status: 'APPROVED' }]));
  });

  it("refuses yourself, a bootstrap admin, the last active admin; an unknown or already deleted id is 404; with a second admin the first can be deleted", async () => {
    const me = await byEmail(admin.email);
    await expect(deleteUser(me.id, admin.email)).rejects.toMatchObject({ status: 409, message: 'You cannot delete yourself.' });
    await expect(deleteUser('00000000-0000-0000-0000-000000000000', admin.email)).rejects.toMatchObject({ status: 404 });

    process.env.ADMIN_EMAILS = 'env@x.co';
    const env = await createUser({ email: 'env@x.co' }, admin.email);
    await expect(deleteUser(env.id, admin.email)).rejects.toMatchObject({ status: 409, message: 'Bootstrap admins (ADMIN_EMAILS) cannot be deleted.' });
    process.env.ADMIN_EMAILS = '';

    const other = await createUser({ email: 'second@x.co', roles: ['admin'] }, admin.email);
    await updateUser(other.id, { active: false }, admin.email);
    await expect(deleteUser(me.id, other.email)).rejects.toMatchObject({ status: 409, message: 'At least one active admin is required.' });
    await updateUser(other.id, { active: true }, admin.email);

    await deleteUser(me.id, other.email); // `other` is a second active admin
    await expect(deleteUser(me.id, other.email)).rejects.toMatchObject({ status: 404, message: 'User not found.' });
  });

  it('the same email can create a new user right after a delete (createUser succeeds, new id)', async () => {
    const u = await createUser({ email: 's@x.co', roles: ['seller'] }, admin.email);
    await deleteUser(u.id, admin.email);
    const again = await createUser({ email: 's@x.co', roles: ['seller'] }, admin.email);
    expect(again.id).not.toBe(u.id);
    expect(again.email).toBe('s@x.co');
  });
});

describe('seller profiles (public name and contact)', () => {
  it('saves, trims, normalises the phone, and blank optional fields clear to nothing', async () => {
    const s = await makeSeller('s@x.co', 'S');
    const saved = await saveProfile(s.id, { displayName: ' Shauk & Co ', publicPhone: '+91 99898 98999', publicEmail: 'hi@shauk.co', instagram: 'shauk', youtube: '@shauk' });
    // A seller's public email is always their registration email, whatever is sent.
    expect(saved).toEqual({ userId: s.id, displayName: 'Shauk & Co', publicPhone: '+919989898999', publicEmail: 's@x.co', instagram: 'shauk', youtube: '@shauk' });
    const cleared = await saveProfile(s.id, { displayName: 'Shauk & Co', publicPhone: '', publicEmail: '  ', instagram: '', youtube: '' });
    expect(cleared).toEqual({ userId: s.id, displayName: 'Shauk & Co', publicEmail: 's@x.co' });
    expect(JSON.stringify(cleared)).not.toContain('null');
  });
  it('validates: name required, phone format, email format, lengths', async () => {
    const s = await makeSeller('s@x.co', 'S');
    for (const bad of [{ displayName: '' }, { displayName: 'x'.repeat(101) }, { displayName: 'A', publicPhone: '12345' }, { displayName: 'A', publicPhone: '5989898999' }, { displayName: 'A', publicEmail: 'nope' }, { displayName: 'A', instagram: 'x'.repeat(201) }, null, []])
      await expect(saveProfile(s.id, bad)).rejects.toMatchObject({ status: 400 });
  });
  it('only sellers/admins have profiles; unknown user is 404; profile name shows on their products', async () => {
    const buyer = await giveRole('buyer@x.co', 'customer');
    await expect(saveProfile(buyer.id, { displayName: 'X' })).rejects.toMatchObject({ status: 400, message: 'That user is not a seller.' });
    await expect(saveProfile('00000000-0000-0000-0000-000000000000', { displayName: 'X' })).rejects.toMatchObject({ status: 404 });
    const s = await makeSeller('s@x.co', 'Old Name');
    const p = await createProduct(base, s.actor);
    await saveProfile(s.id, { displayName: 'New Name', instagram: 'newname' });
    const { getProductForAdmin } = await import('@/lib/admin-posts');
    expect(await getProductForAdmin(p.id)).toMatchObject({ seller: 'New Name', instagram: 'newname' });
  });
  it('getProfileByEmail falls back to the user name when no profile exists yet', async () => {
    const p = await getProfileByEmail('fresh@x.co');
    expect(p).toMatchObject({ displayName: 'fresh' });
    expect((await (await getTestDb()).select().from(users).where(eq(users.email, 'fresh@x.co')))).toHaveLength(1);
  });
});

describe('bootstrap (ADMIN_EMAILS) admins are protected', () => {
  it('cannot be deactivated or lose the admin role, even by another admin', async () => {
    process.env.ADMIN_EMAILS = 'boot@x.co';
    const boot = await createUser({ email: 'boot@x.co', roles: ['admin'] }, admin.email);
    await expect(updateUser(boot.id, { active: false }, admin.email)).rejects.toMatchObject({ status: 409, message: expect.stringContaining('ADMIN_EMAILS') });
    await expect(updateUser(boot.id, { roles: ['seller'] }, admin.email)).rejects.toMatchObject({ status: 409 });
    await expect(updateUser(boot.id, { roles: [] }, admin.email)).rejects.toMatchObject({ status: 409 });
    expect((await updateUser(boot.id, { roles: ['admin', 'seller'] }, admin.email)).roles).toEqual(['admin', 'seller']);
    await expect(deleteUser(boot.id, admin.email)).rejects.toMatchObject({ status: 409, message: 'Bootstrap admins (ADMIN_EMAILS) cannot be deleted.' });
  });
});

describe('seller profiles: onboarding fields', () => {
  const ENV = ['S3_BUCKET', 'S3_REGION', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'S3_PUBLIC_BASE_URL'];
  afterEach(() => { for (const k of ENV) delete process.env[k]; });
  const withStorage = () => Object.assign(process.env, { S3_BUCKET: 'b', S3_REGION: 'ap-south-1', AWS_ACCESS_KEY_ID: 'k', AWS_SECRET_ACCESS_KEY: 's' });
  const own = (id: string, f = 'a.png') => `https://b.s3.ap-south-1.amazonaws.com/logos/${id}/${f}`;
  const seed = async () => { await (await getTestDb()).insert(categories).values({ name: 'Pottery' }).onConflictDoNothing(); };

  it('stores and returns website, category, logo, whatsapp (10 digits) and de-duplicated contact methods', async () => {
    await seed();
    const s = await makeSeller('s@x.co', 'S');
    const saved = await saveProfile(s.id, {
      displayName: 'S', publicPhone: '9989898999', instagram: 'shauk', website: 'https://shauk.co', category: 'pottery',
      logoUrl: 'https://cdn.example.com/l.png', whatsapp: '+91 99898 98999', contactMethods: ['whatsapp', 'phone', 'whatsapp', 'bogus', 'website'],
    });
    expect(saved).toMatchObject({ website: 'https://shauk.co', category: 'Pottery', logoUrl: 'https://cdn.example.com/l.png', whatsapp: '9989898999', contactMethods: ['whatsapp', 'website', 'phone'] });
    expect(await getProfileByEmail('s@x.co')).toMatchObject({ website: 'https://shauk.co', whatsapp: '9989898999' });
  });
  it('saves without the new fields, keeps stored ones when the keys are absent, and clears them when empty', async () => {
    await seed();
    const s = await makeSeller('s@x.co', 'S');
    expect(await saveProfile(s.id, { displayName: 'S' })).toEqual({ userId: s.id, displayName: 'S', publicEmail: 's@x.co' });
    await saveProfile(s.id, { displayName: 'S', website: 'https://shauk.co', category: 'Pottery', contactMethods: ['website'] });
    expect(await saveProfile(s.id, { displayName: 'S2' })).toMatchObject({ website: 'https://shauk.co', category: 'Pottery', contactMethods: ['website'] });
    const cleared = await saveProfile(s.id, { displayName: 'S', website: '', category: '', contactMethods: [] });
    expect(cleared).toEqual({ userId: s.id, displayName: 'S', publicEmail: 's@x.co' });
  });
  it('rejects an invalid website, whatsapp, category and contact methods with the onboarding messages, naming the field', async () => {
    const s = await makeSeller('s@x.co', 'S');
    const cases: [object, string, string][] = [
      [{ website: 'ftp://x.co' }, 'website', 'Enter a website starting with http:// or https://.'],
      [{ website: 'x'.repeat(201) }, 'website', 'Website must be 200 characters or fewer.'],
      [{ whatsapp: '12345' }, 'whatsapp', 'Enter a valid WhatsApp number.'],
      [{ category: 'Nope' }, 'category', 'category must be an existing category. Create it first.'],
      [{ contactMethods: 'whatsapp' }, 'contactMethods', 'Choose at least one way for customers to reach you.'],
      [{ contactMethods: ['fax'] }, 'contactMethods', 'Choose at least one way for customers to reach you.'],
      [{ contactMethods: ['whatsapp'] }, 'whatsapp', 'Enter a valid WhatsApp number.'],
      [{ contactMethods: ['instagram'] }, 'instagram', 'Add your Instagram handle.'],
      [{ contactMethods: ['website'] }, 'website', 'Add your website.'],
      [{ contactMethods: ['phone'] }, 'publicPhone', 'Add a public phone to list Phone.'],
    ];
    for (const [extra, field, message] of cases)
      await expect(saveProfile(s.id, { displayName: 'S', ...extra })).rejects.toMatchObject({ status: 400, field, message });
    expect(await getProfileByEmail('s@x.co')).toEqual({ userId: s.id, displayName: 'S' });
  });
  it('contact methods are checked against the stored whatsapp/website when the keys are absent', async () => {
    const s = await makeSeller('s@x.co', 'S');
    await saveProfile(s.id, { displayName: 'S', whatsapp: '9989898999' });
    expect((await saveProfile(s.id, { displayName: 'S', contactMethods: ['whatsapp'] })).contactMethods).toEqual(['whatsapp']);
  });
  it('with storage configured the logo must be in the caller own logos/ folder; an unchanged stored logo saves again', async () => {
    const s = await makeSeller('s@x.co', 'S');
    const other = await makeSeller('o@x.co', 'O');
    await saveProfile(s.id, { displayName: 'S', logoUrl: 'https://legacy.example.com/old.png' }); // saved before storage was configured
    withStorage();
    for (const url of [own(other.id), 'https://evil.example.com/a.png', own(s.id, '../x.png'), `https://b.s3.ap-south-1.amazonaws.com/logos/${s.id}/`])
      await expect(saveProfile(s.id, { displayName: 'S', logoUrl: url })).rejects.toMatchObject({ status: 400, field: 'logoUrl', message: 'Upload your logo.' });
    expect((await saveProfile(s.id, { displayName: 'S', logoUrl: 'https://legacy.example.com/old.png' })).logoUrl).toBe('https://legacy.example.com/old.png');
    expect((await saveProfile(s.id, { displayName: 'S', logoUrl: own(s.id) })).logoUrl).toBe(own(s.id));
    expect((await saveProfile(s.id, { displayName: 'S', logoUrl: own(s.id) })).logoUrl).toBe(own(s.id));
  });
  it('an unchanged stored category still saves after the category was deleted', async () => {
    await (await getTestDb()).insert(categories).values({ name: 'Temp Craft' });
    const s = await makeSeller('s@x.co', 'S');
    await saveProfile(s.id, { displayName: 'S', category: 'Temp Craft' });
    await (await getTestDb()).delete(categories).where(eq(categories.name, 'Temp Craft'));
    expect((await saveProfile(s.id, { displayName: 'S', category: 'Temp Craft' })).category).toBe('Temp Craft');
    await expect(saveProfile(s.id, { displayName: 'S', category: 'Textiles' })).rejects.toMatchObject({ field: 'category' });
  });
  it('without storage any http(s) logo link is accepted and other schemes are not', async () => {
    const s = await makeSeller('s@x.co', 'S');
    await expect(saveProfile(s.id, { displayName: 'S', logoUrl: 'javascript:alert(1)' })).rejects.toMatchObject({ status: 400, field: 'logoUrl' });
    expect((await saveProfile(s.id, { displayName: 'S', logoUrl: 'https://cdn.example.com/a.png' })).logoUrl).toBe('https://cdn.example.com/a.png');
    vi.stubEnv('NODE_ENV', 'production');
    try {
      await expect(saveProfile(s.id, { displayName: 'S', logoUrl: 'https://cdn.example.com/b.png' })).rejects.toMatchObject({ status: 400, field: 'logoUrl', message: 'Upload your logo.' });
      expect((await saveProfile(s.id, { displayName: 'S', logoUrl: 'https://cdn.example.com/a.png' })).logoUrl).toBe('https://cdn.example.com/a.png'); // the stored one may be saved again
    } finally { vi.unstubAllEnvs(); }
  });
});

describe('archive and deleted users', () => {
  const markDeleted = async (id: string) => (await getTestDb()).update(users).set({ deletedAt: new Date() }).where(eq(users.id, id));
  const archiveRows = async (id: string) => (await getTestDb()).select().from(userArchive).where(eq(userArchive.userId, id));

  it("deactivating a live user writes one 'deactivated' archive row (snapshot has user, roles, products, workshops, archivedBy = the admin's id); activating again writes none; deactivating an already inactive user writes none", async () => {
    const s = await makeSeller('s@x.co', 'S');
    const p = await createProduct(base, s.actor);
    const w = await createWorkshop({ title: 'T', type: 'FREE', pricePaise: 0, cityRef: cityRef('Jaipur'), venue: 'V', date: '2099-12-01', time: '10:00', seats: 5, host: 'H', hostId: s.id, description: 'D' });
    const me = await byEmail(admin.email);
    await updateUser(s.id, { active: false }, admin.email);
    const rows = await archiveRows(s.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: s.id, email: 's@x.co', reason: 'deactivated', archivedBy: me.id });
    const snap = rows[0].snapshot as Record<string, any>;
    expect(snap.user).toMatchObject({ id: s.id, email: 's@x.co', active: true });
    expect(snap.roles).toHaveLength(1);
    expect(snap.sellerProfile).toMatchObject({ userId: s.id, displayName: 'S' });
    expect(snap.products).toEqual([{ id: p.id, status: p.status }]);
    expect(snap.workshops).toEqual([{ id: w.id, status: w.status }]);
    await updateUser(s.id, { active: true }, admin.email);
    await updateUser(s.id, { name: 'Renamed' }, admin.email);
    expect(await archiveRows(s.id)).toHaveLength(1);
    await updateUser(s.id, { active: false }, admin.email);
    expect(await archiveRows(s.id)).toHaveLength(2);
    await updateUser(s.id, { active: false }, admin.email); // already inactive
    expect(await archiveRows(s.id)).toHaveLength(2);
  });

  it('listUsers, updateUser and the last-admin count ignore a user whose deleted_at is set', async () => {
    const other = await createUser({ email: 'second@x.co', roles: ['admin'] }, admin.email);
    const me = await byEmail(admin.email);
    await markDeleted(other.id);
    expect((await listUsers()).some(u => u.id === other.id)).toBe(false);
    await expect(updateUser(other.id, { active: true }, admin.email)).rejects.toMatchObject({ status: 404, message: 'User not found.' });
    // the deleted admin no longer counts, so `me` is the last active admin
    await expect(updateUser(me.id, { active: false }, 'actor@x.co')).rejects.toMatchObject({ status: 409, message: 'At least one active admin is required.' });
  });

  it('getProfileById and saveProfile answer 404 for a deleted user', async () => {
    const s = await makeSeller('s@x.co', 'S');
    await markDeleted(s.id);
    await expect(getProfileById(s.id)).rejects.toMatchObject({ status: 404, message: 'User not found.' });
    await expect(saveProfile(s.id, { displayName: 'S' })).rejects.toMatchObject({ status: 404, message: 'User not found.' });
  });
});

describe('changeUserEmail', () => {
  const NIL = '00000000-0000-0000-0000-000000000000';
  const rowOf = async (id: string) => (await (await getTestDb()).select().from(users).where(eq(users.id, id)))[0];
  const archiveRows = async (id: string) => (await getTestDb()).select().from(userArchive).where(eq(userArchive.userId, id));

  it("changes the email (lower-case, trimmed), keeps roles, products and seller profile, nulls google_sub, and writes an 'email_changed' archive row with previousEmail and newEmail", async () => {
    const s = await makeSeller('old@x.co', 'S');
    const db = await getTestDb();
    await db.update(users).set({ googleSub: 'g-1' }).where(eq(users.id, s.id));
    const p = await createProduct(base, s.actor);
    const me = await byEmail(admin.email);
    const out = await changeUserEmail(s.id, { email: '  New.Addr@X.co ' }, admin.email);
    expect(out).toMatchObject({ id: s.id, email: 'new.addr@x.co', roles: ['seller'], products: 1, active: true });
    expect(out).toEqual(await byEmail('new.addr@x.co'));
    expect(await rowOf(s.id)).toMatchObject({ email: 'new.addr@x.co', googleSub: null });
    expect(await db.select().from(userRoles).where(eq(userRoles.userId, s.id))).toHaveLength(1);
    expect(await db.select().from(sellerProfiles).where(eq(sellerProfiles.userId, s.id))).toHaveLength(1);
    expect((await db.select().from(products).where(eq(products.id, p.id)))[0].sellerId).toBe(s.id);
    const rows = await archiveRows(s.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: s.id, email: 'old@x.co', googleSub: 'g-1', reason: 'email_changed', archivedBy: me.id });
    expect(rows[0].snapshot).toMatchObject({ user: { id: s.id, email: 'old@x.co' }, previousEmail: 'old@x.co', newEmail: 'new.addr@x.co' });
  });

  it('refuses an invalid, empty or non-string email (400)', async () => {
    const u = await createUser({ email: 'u@x.co' }, admin.email);
    for (const email of ['', '   ', 'nope', 'a@b', 'a b@c.co', 'x'.repeat(260) + '@x.co', 5, null, undefined])
      await expect(changeUserEmail(u.id, { email }, admin.email)).rejects.toMatchObject({ status: 400, message: 'Enter a valid email address.' });
    await expect(changeUserEmail(u.id, null, admin.email)).rejects.toMatchObject({ status: 400 });
    expect(await archiveRows(u.id)).toHaveLength(0);
  });

  it('refuses the same email as the current one (ignoring case), and an email another account holds (ignoring case and spaces)', async () => {
    const u = await createUser({ email: 'u@x.co' }, admin.email);
    await createUser({ email: 'taken@x.co' }, admin.email);
    await expect(changeUserEmail(u.id, { email: ' U@X.co ' }, admin.email)).rejects.toMatchObject({ status: 400, message: 'The new email is the same as the current one.' });
    await expect(changeUserEmail(u.id, { email: '  TAKEN@x.co ' }, admin.email)).rejects.toMatchObject({ status: 409, message: 'That email already belongs to another account.' });
    expect(await archiveRows(u.id)).toHaveLength(0);
    expect((await rowOf(u.id)).email).toBe('u@x.co');
  });

  it('refuses yourself, a bootstrap admin (current email in ADMIN_EMAILS), a new email in ADMIN_EMAILS, and a deleted or unknown id (404)', async () => {
    const me = await byEmail(admin.email);
    await expect(changeUserEmail(me.id, { email: 'me2@x.co' }, admin.email)).rejects.toMatchObject({ status: 409, message: 'You cannot change your own email.' });

    process.env.ADMIN_EMAILS = 'Boot@x.co';
    const boot = await createUser({ email: 'boot@x.co' }, admin.email);
    await expect(changeUserEmail(boot.id, { email: 'else@x.co' }, admin.email)).rejects.toMatchObject({ status: 409, message: 'This account is a bootstrap admin (ADMIN_EMAILS). Change ADMIN_EMAILS first.' });
    const u = await createUser({ email: 'u@x.co' }, admin.email);
    await expect(changeUserEmail(u.id, { email: ' BOOT@x.co ' }, admin.email)).rejects.toMatchObject({ status: 409 });
    await expect(changeUserEmail(u.id, { email: 'new-boot@x.co' }, admin.email)).resolves.toMatchObject({ email: 'new-boot@x.co' });
    process.env.ADMIN_EMAILS = 'new2@x.co';
    await expect(changeUserEmail(u.id, { email: 'new2@x.co' }, admin.email)).rejects.toMatchObject({ status: 409, message: 'That email is a bootstrap admin address (ADMIN_EMAILS).' });
    process.env.ADMIN_EMAILS = '';

    await expect(changeUserEmail(NIL, { email: 'z@x.co' }, admin.email)).rejects.toMatchObject({ status: 404, message: 'User not found.' });
    const gone = await createUser({ email: 'gone@x.co' }, admin.email);
    await deleteUser(gone.id, admin.email);
    await expect(changeUserEmail(gone.id, { email: 'z@x.co' }, admin.email)).rejects.toMatchObject({ status: 404, message: 'User not found.' });
  });

  it("a deleted user's original email is free again: another user can take it", async () => {
    const gone = await createUser({ email: 'gone@x.co' }, admin.email);
    const u = await createUser({ email: 'u@x.co' }, admin.email);
    await deleteUser(gone.id, admin.email);
    expect(await changeUserEmail(u.id, { email: 'Gone@x.co' }, admin.email)).toMatchObject({ id: u.id, email: 'gone@x.co' });
  });

  it("the public email follows the login email only when it equals it; a customer with no roles and a seller with no profile row change without error", async () => {
    const db = await getTestDb();
    const same = await makeSeller('same@x.co', 'Same');
    await db.update(sellerProfiles).set({ publicEmail: 'same@x.co' }).where(eq(sellerProfiles.userId, same.id));
    await changeUserEmail(same.id, { email: 'same2@x.co' }, admin.email);
    expect((await db.select().from(sellerProfiles).where(eq(sellerProfiles.userId, same.id)))[0].publicEmail).toBe('same2@x.co');

    const diff = await makeSeller('diff@x.co', 'Diff');
    await db.update(sellerProfiles).set({ publicEmail: 'shop@x.co' }).where(eq(sellerProfiles.userId, diff.id));
    await changeUserEmail(diff.id, { email: 'diff2@x.co' }, admin.email);
    expect((await db.select().from(sellerProfiles).where(eq(sellerProfiles.userId, diff.id)))[0].publicEmail).toBe('shop@x.co');

    const customer = await createUser({ email: 'cust@x.co' }, admin.email);
    expect(await changeUserEmail(customer.id, { email: 'cust2@x.co' }, admin.email)).toMatchObject({ roles: [], email: 'cust2@x.co' });

    const noProfile = await createUser({ email: 'np@x.co', roles: ['seller'] }, admin.email);
    await db.delete(sellerProfiles).where(eq(sellerProfiles.userId, noProfile.id));
    expect(await changeUserEmail(noProfile.id, { email: 'np2@x.co' }, admin.email)).toMatchObject({ roles: ['seller'], email: 'np2@x.co' });
    expect(await db.select().from(sellerProfiles).where(eq(sellerProfiles.userId, noProfile.id))).toHaveLength(0);
  });
});

describe('impact summary: getUserImpact (what a deactivate or delete would change)', () => {
  const NIL = '00000000-0000-0000-0000-000000000000';
  const ws = (hostId: string, status: 'APPROVED' | 'DRAFT') => ({ title: 'T', type: 'FREE', pricePaise: 0, cityRef: cityRef('Jaipur'), venue: 'V', date: '2099-12-01', time: '10:00', seats: 50, host: 'H', hostId, description: 'D', status });
  const setStatus = async (t: typeof products | typeof workshops, id: string, status: string) => { await (await getTestDb()).update(t).set({ status }).where(eq(t.id, id)); };

  it('counts live and draft products and live workshops separately; archived ones count nowhere', async () => {
    const s = await makeSeller('s@x.co', 'S');
    const live1 = await createProduct(base, s.actor);
    const live2 = await createProduct(base, s.actor);
    const draft = await createProduct(base, s.actor);
    const archived = await createProduct(base, s.actor);
    await setStatus(products, live1.id, 'APPROVED'); await setStatus(products, live2.id, 'APPROVED');
    await setStatus(products, draft.id, 'DRAFT'); await setStatus(products, archived.id, 'ARCHIVED');
    const wLive = await createWorkshop(ws(s.id, 'APPROVED'));
    await createWorkshop(ws(s.id, 'DRAFT'));
    const wOld = await createWorkshop(ws(s.id, 'APPROVED'));
    await setStatus(workshops, wOld.id, 'ARCHIVED');
    const out = await getUserImpact(s.id, admin.email);
    expect(out).toMatchObject({ email: 's@x.co', roles: ['seller'], liveProducts: 2, draftProducts: 1, liveWorkshops: 1, ordersPlaced: 0, bookingsMade: 0, bookingsOnLiveWorkshops: 0 });
    expect(out.protectedReason).toBeUndefined();
    expect(wLive.id).toBeTruthy();
  });

  it("bookingsOnLiveWorkshops counts bookings on the person's APPROVED workshops only (not on DRAFT or ARCHIVED ones)", async () => {
    const host = await makeSeller('host@x.co', 'H');
    const wLive = await createWorkshop(ws(host.id, 'APPROVED'));
    const wDraft = await createWorkshop(ws(host.id, 'DRAFT'));
    const wArch = await createWorkshop(ws(host.id, 'APPROVED'));
    const other = await makeSeller('other@x.co', 'O');
    const wOther = await createWorkshop(ws(other.id, 'APPROVED'));
    await createBooking({ workshopId: wLive.id }, 'a@x.co');
    await createBooking({ workshopId: wLive.id }, 'b@x.co');
    await createBooking({ workshopId: wArch.id }, 'a@x.co');
    await createBooking({ workshopId: wOther.id }, 'a@x.co');
    await setStatus(workshops, wArch.id, 'ARCHIVED');
    await setStatus(workshops, wDraft.id, 'DRAFT');
    const db = await getTestDb();
    await db.insert(bookings).values({ id: 'bk-draft', userId: host.id, workshopId: wDraft.id, title: 'T', attendeeName: 'A', email: 'a@x.co', quantity: 1, totalPaise: 0, status: 'CONFIRMED', note: '' });
    const out = await getUserImpact(host.id, admin.email);
    expect(out).toMatchObject({ liveWorkshops: 1, bookingsOnLiveWorkshops: 2, bookingsMade: 1 });
  });

  it("ordersPlaced and bookingsMade count the person's own rows", async () => {
    const s = await makeSeller('s@x.co', 'S');
    const p = await createProduct({ ...base, stock: 10 }, s.actor);
    await setStatus(products, p.id, 'APPROVED');
    const w = await createWorkshop(ws(s.id, 'APPROVED'));
    await createOrder({ items: [{ productId: p.id, quantity: 1 }] }, 'buyer@x.co');
    await createOrder({ items: [{ productId: p.id, quantity: 1 }] }, 'buyer@x.co');
    await createOrder({ items: [{ productId: p.id, quantity: 1 }] }, 'x@x.co');
    await createBooking({ workshopId: w.id }, 'buyer@x.co');
    await createBooking({ workshopId: w.id }, 'x@x.co');
    const buyer = await byEmail('buyer@x.co');
    expect(await getUserImpact(buyer.id, admin.email)).toMatchObject({ email: 'buyer@x.co', roles: [], ordersPlaced: 2, bookingsMade: 1, liveProducts: 0, liveWorkshops: 0, bookingsOnLiveWorkshops: 0 });
  });

  it("roles lists the stored seller and admin roles, sorted", async () => {
    const u = await createUser({ email: 'both@x.co', roles: ['seller', 'admin'] }, admin.email);
    expect((await getUserImpact(u.id, admin.email)).roles).toEqual(['admin', 'seller']);
  });

  it("protectedReason is 'yourself' for the actor, 'bootstrap admin' for an ADMIN_EMAILS address, 'last active admin' for the only active admin, and undefined otherwise (a second admin removes the last-admin reason)", async () => {
    const me = await byEmail(admin.email);
    const plain = await createUser({ email: 'plain@x.co' }, admin.email);
    expect((await getUserImpact(plain.id, admin.email)).protectedReason).toBeUndefined();
    // the only active admin, seen by someone else
    expect((await getUserImpact(me.id, 'someone@x.co')).protectedReason).toBe('last active admin');
    // the actor outranks every other reason
    expect((await getUserImpact(me.id, admin.email)).protectedReason).toBe('yourself');
    // a second admin removes the last-admin reason
    const second = await createUser({ email: 'second@x.co', roles: ['admin'] }, admin.email);
    expect((await getUserImpact(me.id, 'someone@x.co')).protectedReason).toBeUndefined();
    expect((await getUserImpact(second.id, admin.email)).protectedReason).toBeUndefined();
    // bootstrap admin outranks last active admin; with ADMIN_EMAILS set, the DB admin rows still count
    process.env.ADMIN_EMAILS = 'second@x.co';
    expect((await getUserImpact(second.id, admin.email)).protectedReason).toBe('bootstrap admin');
    expect((await getUserImpact(second.id, 'second@x.co')).protectedReason).toBe('yourself');
    // a deactivated second admin no longer counts
    process.env.ADMIN_EMAILS = '';
    await updateUser(second.id, { active: false }, admin.email);
    expect((await getUserImpact(me.id, 'someone@x.co')).protectedReason).toBe('last active admin');
  });

  it('a deleted or unknown id answers 404', async () => {
    const gone = await createUser({ email: 'gone@x.co' }, admin.email);
    await deleteUser(gone.id, admin.email);
    await expect(getUserImpact(gone.id, admin.email)).rejects.toMatchObject({ status: 404, message: 'User not found.' });
    await expect(getUserImpact(NIL, admin.email)).rejects.toMatchObject({ status: 404, message: 'User not found.' });
  });
});
