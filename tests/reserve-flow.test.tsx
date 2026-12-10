// @vitest-environment jsdom
// The whole "Reserve a spot" flow, from the form to the database: the real StoreProvider, the real dialog, the real
// POST /api/bookings handler and the real createBooking on a real (in-memory) Postgres. Only the network hop, the
// Google session and the mail transport are stood in for. Filling in the form IS the reservation: no payment,
// no approval step, the seats are held the moment the request is accepted.
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));
const authMock = vi.hoisted(() => vi.fn());
vi.mock('@/auth', () => ({ auth: authMock }));
const session = vi.hoisted(() => ({ value: { data: null as unknown, status: 'unauthenticated' } }));
vi.mock('next-auth/react', () => ({ useSession: () => session.value, signIn: vi.fn() }));

import { POST as bookingsRoute } from '@/app/api/bookings/route';
import { StoreProvider, useStore } from '@/components/StoreProvider';
import { createBooking } from '@/lib/orders';
import { setMailSenderForTests, type Mail } from '@/lib/mailer';
import { resetTestDb, snapshot } from './helpers/testdb';
import type { Workshop } from '@/lib/types';

let sent: Mail[] = [];
let posts: unknown[] = [];

function signIn(email = 'asha@example.com', name = 'Asha Rao') {
  authMock.mockResolvedValue({ user: { email, name, role: 'customer' } });
  session.value = { data: { user: { email, name } }, status: 'authenticated' };
}

beforeEach(async () => {
  await resetTestDb();
  sent = []; posts = []; refresh.mockClear(); authMock.mockReset(); authMock.mockResolvedValue(null);
  session.value = { data: null, status: 'unauthenticated' };
  setMailSenderForTests(async m => { sent.push(m); });
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  // the browser's fetch, answered by the real route handler
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    posts.push(JSON.parse(String(init.body)));
    expect(url).toBe('/api/bookings');
    return bookingsRoute(new Request(`http://x${url}`, init));
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); setMailSenderForTests(null); });

function OpenButton({ w }: { w: Workshop }) {
  const { openBooking } = useStore();
  return <button onClick={() => openBooking(w)}>open {w.id}</button>;
}
const workshop = async (id: string) => (await snapshot()).workshops.find(w => w.id === id)!;
async function openDialog(id: string) {
  const w = await workshop(id);
  render(<StoreProvider><OpenButton w={w} /></StoreProvider>);
  fireEvent.click(screen.getByText(`open ${id}`));
}
const dlg = () => within(document.querySelector('dialog[aria-labelledby="booking-title"]') as HTMLElement); // the cart dialog has name and email fields too
const seatOptions = () => Array.from((dlg().getByLabelText(/number of seats/i) as HTMLSelectElement).options).map(o => o.value);
const fill = (name: string, email: string, seats?: number) => {
  fireEvent.change(dlg().getByLabelText(/your name/i), { target: { value: name } });
  fireEvent.change(dlg().getByLabelText(/^email/i), { target: { value: email } });
  if (seats) fireEvent.change(dlg().getByLabelText(/number of seats/i), { target: { value: String(seats) } });
};
const submit = () => act(async () => { fireEvent.click(dlg().getByRole('button', { name: 'Reserve spot' })); });
const toast = () => screen.getByRole('status').textContent;

describe('reserving a spot, end to end', () => {
  it('a paid workshop: the seats are held as soon as the form is sent, all nine left in one go (12 seats, 3 booked)', async () => {
    signIn();
    await openDialog('w1');
    expect(seatOptions()).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
    fill('Asha Rao', 'asha@example.com', 9);
    await submit();

    expect(posts).toEqual([{ workshopId: 'w1', attendeeName: 'Asha Rao', email: 'asha@example.com', quantity: 9 }]);
    const db = await snapshot();
    expect(db.bookings).toHaveLength(1);
    expect(db.bookings[0]).toMatchObject({ workshopId: 'w1', attendeeName: 'Asha Rao', email: 'asha@example.com', quantity: 9, totalPaise: 49900 * 9, status: 'DEMO_BOOKING_CREATED', userEmail: 'asha@example.com' });
    expect(db.workshops.find(w => w.id === 'w1')).toMatchObject({ seats: 12, booked: 12 });
    expect(toast()).toMatch(/^Booking created — .*No payment collected\.$/);
    expect(dlg().queryByLabelText(/your name/i)).toBeNull(); // dialog closed
    expect(refresh).toHaveBeenCalled(); // the page re-reads the seats left
    await waitFor(() => expect(sent.length).toBeGreaterThan(0));
    expect(sent.some(m => /reservation/i.test(m.subject) && /9 seats/.test(m.subject))).toBe(true); // the host hears about it
  });

  it('a free workshop: confirmed straight away, no payment', async () => {
    signIn();
    await openDialog('w3');
    expect(dlg().getByRole('heading', { name: 'Reserve your free spot' })).toBeTruthy();
    fill('Asha Rao', 'asha@example.com', 2);
    await submit();
    const db = await snapshot();
    expect(db.bookings[0]).toMatchObject({ workshopId: 'w3', quantity: 2, totalPaise: 0, status: 'CONFIRMED_FREE_DEMO' });
    expect(db.workshops.find(w => w.id === 'w3')!.booked).toBe(8);
    expect(toast()).toMatch(/^Free spot confirmed — .*No payment collected\.$/);
  });

  it('the same visitor can reserve again later, each form is its own reservation', async () => {
    signIn();
    await openDialog('w1');
    fill('Asha Rao', 'asha@example.com', 2);
    await submit();
    fireEvent.click(screen.getByText('open w1'));
    fill('Asha Rao', 'asha@example.com', 1);
    await submit();
    const db = await snapshot();
    expect(db.bookings.map(b => b.quantity)).toEqual([2, 1]);
    expect(db.workshops.find(w => w.id === 'w1')!.booked).toBe(6);
  });

  it('someone else took the seats while the dialog was open: refused, nothing saved, the form keeps what was typed', async () => {
    signIn();
    await openDialog('w1');
    await createBooking({ workshopId: 'w1', attendeeName: 'Other', email: 'o@x.co', quantity: 9 }, 'o@x.co'); // w1 is now full
    fill('Asha Rao', 'asha@example.com', 3);
    await submit();
    expect(toast()).toBe('Not enough seats remaining.');
    const db = await snapshot();
    expect(db.bookings).toHaveLength(1); // only the other visitor's
    expect(db.workshops.find(w => w.id === 'w1')!.booked).toBe(12);
    expect((dlg().getByLabelText(/your name/i) as HTMLInputElement).value).toBe('Asha Rao'); // dialog still open
  });

  it('a full workshop still opens a one-seat form and the server says no', async () => {
    signIn();
    await createBooking({ workshopId: 'w1', quantity: 9 }, 'o@x.co');
    await openDialog('w1');
    expect(seatOptions()).toEqual(['1']);
    fill('Asha Rao', 'asha@example.com');
    await submit();
    expect(toast()).toBe('Not enough seats remaining.');
    expect((await snapshot()).bookings).toHaveLength(1);
  });

  it('not signed in: the form cannot be sent, only a Google sign-in is offered, and the API itself says 401', async () => {
    await openDialog('w1');
    expect(dlg().queryByRole('button', { name: 'Reserve spot' })).toBeNull();
    expect(dlg().getByRole('button', { name: /sign in with google/i })).toBeTruthy();
    const r = await bookingsRoute(new Request('http://x/api/bookings', { method: 'POST', body: JSON.stringify({ workshopId: 'w1', quantity: 1 }), headers: { 'content-type': 'application/json' } }));
    expect(r.status).toBe(401);
    expect((await snapshot()).bookings).toHaveLength(0);
  });

  it('a seat count the form never offers (0, 10, 1.5) is refused by the API with 409 and holds nothing', async () => {
    signIn();
    for (const quantity of [0, 10, 1.5, -2]) {
      const r = await bookingsRoute(new Request('http://x/api/bookings', { method: 'POST', body: JSON.stringify({ workshopId: 'w1', quantity }), headers: { 'content-type': 'application/json' } }));
      expect(r.status).toBe(409);
    }
    const db = await snapshot();
    expect(db.bookings).toHaveLength(0);
    expect(db.workshops.find(w => w.id === 'w1')!.booked).toBe(3);
  });
});
