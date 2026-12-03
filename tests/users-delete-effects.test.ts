import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { eq } from 'drizzle-orm';
import { deleteUser, createUser, getUserImpact, changeUserEmail } from '@/lib/users';
import { listSellerWorkshops, updateOwnWorkshop } from '@/lib/seller-workshops';
import { listWorkshopBookings } from '@/lib/workshop-bookings';
import { createProduct, createWorkshop } from '@/lib/admin';
import { createBooking, createOrder, listOrders } from '@/lib/orders';
import { resolveAccess, upsertUserOnSignIn } from '@/lib/roles';
import { hostEmailFor } from '@/lib/booking-notify';
import { teamRecipients } from '@/lib/workshop-notify';
import { listSellerOptions } from '@/lib/admin-posts';
import { getArtist } from '@/lib/artists';
import { artistSlug } from '@/lib/artist-slug';
import { getWorkshopSellerDetail } from '@/lib/workshop-detail';
import { getWorkshopHostPhoto } from '@/lib/workshop-host';
import { orders, sellerProfiles, users } from '@/db/schema';
import { tombstoneEmail } from '@/db/people';
import { admin } from './helpers/actors';
import { getTestDb, giveRole, makeSeller, resetTestDb } from './helpers/testdb';
import { cityRef } from './helpers/cities';

const origAdmins = process.env.ADMIN_EMAILS;
beforeEach(async () => { process.env.ADMIN_EMAILS = ''; await resetTestDb(); await giveRole(admin.email, 'admin'); });
afterEach(() => { process.env.ADMIN_EMAILS = origAdmins; });

const base = { name: 'N', category: 'Pottery', cityRef: cityRef('Jaipur'), pricePaise: 1, description: 'D', stock: 5, status: 'APPROVED' };
const ws = (hostId: string | undefined, extra: Record<string, unknown> = {}) => ({ title: 'T', type: 'FREE', pricePaise: 0, cityRef: cityRef('Jaipur'), venue: 'V', date: '2099-12-01', time: '10:00', seats: 50, host: 'Hosty', ...(hostId ? { hostId } : {}), description: 'D', status: 'APPROVED', ...extra });
const idOf = async (email: string) => (await (await getTestDb()).select({ id: users.id }).from(users).where(eq(users.email, email)))[0].id;

describe('what still sees or contacts a deleted person', () => {
  it('hostEmailFor ignores a deleted host and returns the workshop contact_email (or null), never the placeholder', async () => {
    const host = await makeSeller('host@x.co', 'Host');
    const withContact = await createWorkshop(ws(host.id, { contactEmail: 'studio@x.co' }));
    const noContact = await createWorkshop(ws(host.id));
    expect(await hostEmailFor(withContact.id)).toBe('host@x.co');
    await deleteUser(host.id, admin.email);
    expect(await hostEmailFor(withContact.id)).toBe('studio@x.co');
    expect(await hostEmailFor(noContact.id)).toBeNull();
  });

  it('workshop mail to admins skips a deleted admin', async () => {
    const gone = await createUser({ email: 'ex-admin@x.co', roles: ['admin'] }, admin.email);
    expect(await teamRecipients()).toContain('ex-admin@x.co');
    await deleteUser(gone.id, admin.email);
    const out = await teamRecipients();
    expect(out).not.toContain('ex-admin@x.co');
    expect(out.some(e => e.includes('deleted.invalid'))).toBe(false);
    expect(out).toContain(admin.email);
  });

  it('the admin products seller picker does not list a deleted seller', async () => {
    const s = await makeSeller('gone@x.co', 'Gone Maker');
    await makeSeller('stays@x.co', 'Stays Maker');
    expect((await listSellerOptions()).map(o => o.email)).toContain('gone@x.co');
    await deleteUser(s.id, admin.email);
    const emails = (await listSellerOptions()).map(o => o.email);
    expect(emails).toContain('stays@x.co');
    expect(emails).not.toContain('gone@x.co');
    expect(emails.some(e => e.includes('deleted.invalid'))).toBe(false);
  });

  it("a deleted seller's public artist page no longer resolves", async () => {
    const s = await makeSeller('maker@x.co', 'Maker');
    await createProduct({ ...base, sellerId: s.id }, admin);
    await createWorkshop(ws(s.id));
    const slug = artistSlug('Maker', s.id);
    expect(await getArtist(slug)).toBeDefined();
    await deleteUser(s.id, admin.email);
    expect(await getArtist(slug)).toBeUndefined();
  });

  it('re-registration: signing in again with the same email makes a new user row; the old order stays under the placeholder row', async () => {
    const s = await makeSeller('maker@x.co', 'Maker');
    const p = await createProduct({ ...base, stock: 10, sellerId: s.id }, admin);
    const w = await createWorkshop(ws(s.id));
    await createOrder({ items: [{ productId: p.id, quantity: 1 }] }, 'buyer@x.co');
    await createBooking({ workshopId: w.id }, 'buyer@x.co');
    const oldId = await idOf('buyer@x.co');
    await deleteUser(oldId, admin.email);

    await upsertUserOnSignIn({ email: 'buyer@x.co', name: 'Buyer', sub: 'google-sub-1' });
    const newId = await idOf('buyer@x.co');
    expect(newId).not.toBe(oldId);
    expect(await listOrders({ email: 'buyer@x.co', role: 'customer' })).toEqual([]);

    const db = await getTestDb();
    const [old] = await db.select().from(users).where(eq(users.id, oldId));
    expect(old.email).toBe(tombstoneEmail(oldId));
    expect(old.deletedAt).not.toBeNull();
    expect(await db.select().from(orders).where(eq(orders.userId, oldId))).toHaveLength(1);
    expect(await db.select().from(orders).where(eq(orders.userId, newId))).toHaveLength(0);
  });

  it('an old session cookie for a deleted email resolves to gone until the person signs up again', async () => {
    await createUser({ email: 'person@x.co' }, admin.email);
    expect((await resolveAccess('person@x.co')).gone).toBeUndefined();
    await deleteUser(await idOf('person@x.co'), admin.email);
    expect(await resolveAccess('person@x.co')).toEqual({ role: 'customer', active: true, gone: true });
    await upsertUserOnSignIn({ email: 'person@x.co', name: 'P', sub: 's2' });
    const again = await resolveAccess('person@x.co');
    expect(again.gone).toBeUndefined();
    expect(again.id).toBe(await idOf('person@x.co'));
  });
});

describe('a workshop whose host was deleted still opens (admin workshop detail and host photo)', () => {
  const yoga = { title: 'Morning Flow', kind: 'class', mode: 'online', platform: 'Zoom', joinLink: 'https://zoom.us/j/1', date: '2099-01-05', host: 'Yoga with Swati', description: 'Gentle yoga.', status: 'APPROVED', whatsapp: '9989898999', schedule: { days: ['mon'], time: '07:00', durationMin: 60 } };

  it('linked by host id: no throw, and the deleted account is not shown as the seller', async () => {
    const s = await makeSeller('swati@x.co', 'Yoga with Swati');
    const w = await createWorkshop({ ...yoga, hostId: s.id, contactEmail: 'swati@x.co' });
    await deleteUser(s.id, admin.email);
    const d = await getWorkshopSellerDetail(w.id);
    expect(d.workshop.id).toBe(w.id);
    expect(d.seller).toBeNull();
    expect(d.products).toEqual([]);
  });

  it('linked by the host name on a deleted seller profile: no throw, no seller', async () => {
    const s = await makeSeller('swati@x.co', 'Yoga with Swati');
    const w = await createWorkshop({ ...yoga });
    await deleteUser(s.id, admin.email);
    const d = await getWorkshopSellerDetail(w.id);
    expect(d.workshop.id).toBe(w.id);
    expect(d.seller).toBeNull();
  });

  it('the instructor photo of a deleted host is not shown', async () => {
    const s = await makeSeller('swati@x.co', 'Swati');
    await (await getTestDb()).update(sellerProfiles).set({ logoUrl: 'https://img.test/swati.jpg' }).where(eq(sellerProfiles.userId, s.id));
    const w = await createWorkshop({ ...yoga, hostId: s.id });
    expect(await getWorkshopHostPhoto(w.id)).toBe('https://img.test/swati.jpg');
    await deleteUser(s.id, admin.email);
    expect(await getWorkshopHostPhoto(w.id)).toBeUndefined();
  });
});

describe('getUserImpact.bookingsOnLiveWorkshops leaves out the host\'s own bookings', () => {
  it('a host who books their own live workshop and another person who books it: the count is 1', async () => {
    const host = await makeSeller('host@x.co', 'H');
    const w = await createWorkshop(ws(host.id));
    await createBooking({ workshopId: w.id }, 'host@x.co');
    await createBooking({ workshopId: w.id }, 'guest@x.co');
    expect(await getUserImpact(host.id, admin.email)).toMatchObject({ bookingsOnLiveWorkshops: 1, bookingsMade: 1 });
  });
});

describe('a workshop linked to an account follows the account, never whoever next holds its email', () => {
  const linked = (hostId: string | undefined, contactEmail: string) => ws(hostId, { contactEmail });

  it('after delete: a new account on the freed email does not see, edit or read the bookings of the old linked workshop', async () => {
    const old = await makeSeller('maker@x.co', 'Maker');
    const w = await createWorkshop(linked(old.id, 'maker@x.co'));
    await createBooking({ workshopId: w.id }, 'guest@x.co');
    await deleteUser(old.id, admin.email);

    await upsertUserOnSignIn({ email: 'maker@x.co', name: 'New Person', sub: 'google-sub-new' });
    await makeSeller('maker@x.co', 'New Maker');
    expect(await idOf('maker@x.co')).not.toBe(old.id);
    expect(await listSellerWorkshops('maker@x.co')).toEqual([]);
    expect(await listWorkshopBookings(w.id, { email: 'maker@x.co', role: 'seller' })).toBeUndefined();
    await expect(updateOwnWorkshop(w.id, { title: 'Taken over' }, 'maker@x.co')).rejects.toThrow();
  });

  it('after an email change: whoever takes the old address does not get the linked workshop; the account keeps it under its new email', async () => {
    const s = await makeSeller('old@x.co', 'Maker');
    const w = await createWorkshop(linked(s.id, 'old@x.co'));
    await createBooking({ workshopId: w.id }, 'guest@x.co');
    await changeUserEmail(s.id, { email: 'new@x.co' }, admin.email);

    await makeSeller('old@x.co', 'Someone Else');
    expect(await listSellerWorkshops('old@x.co')).toEqual([]);
    expect(await listWorkshopBookings(w.id, { email: 'old@x.co', role: 'seller' })).toBeUndefined();
    await expect(updateOwnWorkshop(w.id, { title: 'Taken over' }, 'old@x.co')).rejects.toThrow();
    expect((await listSellerWorkshops('new@x.co')).map(x => x.id)).toEqual([w.id]);
  });

  it('a workshop with no linked account belongs to the mailbox in its contact email, and to no other email', async () => {
    await makeSeller('studio@x.co', 'Studio');
    await makeSeller('other@x.co', 'Other');
    const w = await createWorkshop(linked(undefined, 'Studio@X.co'));
    expect((await listSellerWorkshops('studio@x.co')).map(x => x.id)).toEqual([w.id]);
    expect(await listWorkshopBookings(w.id, { email: 'studio@x.co', role: 'seller' })).toBeDefined();
    expect(await listSellerWorkshops('other@x.co')).toEqual([]);
    expect(await listWorkshopBookings(w.id, { email: 'other@x.co', role: 'seller' })).toBeUndefined();
  });

  it('a live seller still sees, edits and reads the bookings of their own linked workshop', async () => {
    const s = await makeSeller('maker@x.co', 'Maker');
    const w = await createWorkshop(linked(s.id, 'maker@x.co'));
    await createBooking({ workshopId: w.id }, 'guest@x.co');
    expect((await listSellerWorkshops('maker@x.co')).map(x => x.id)).toEqual([w.id]);
    expect((await listWorkshopBookings(w.id, { email: 'maker@x.co', role: 'seller' }))?.bookings).toHaveLength(1);
    expect((await updateOwnWorkshop(w.id, { title: 'Renamed' }, 'maker@x.co')).title).toBe('Renamed');
  });
});
