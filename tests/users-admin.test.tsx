// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react';
import { UsersAdmin } from '@/components/UsersAdmin';
import type { AdminUser, UserImpact } from '@/lib/types';

const U = (id: string, email: string, extra: Partial<AdminUser> = {}): AdminUser => ({
  id, email, name: email.split('@')[0], active: true, roles: [], createdAt: '2026-10-01T00:00:00.000Z', products: 0, workshops: 0, orders: 0, bookings: 0, analyticsAccess: false, ...extra,
});
let db: AdminUser[];
let impacts: Record<string, UserImpact | 'fail'>;
const I = (email: string, extra: Partial<UserImpact> = {}): UserImpact => ({
  email, roles: [], liveProducts: 0, draftProducts: 0, liveWorkshops: 0, bookingsOnLiveWorkshops: 0, ordersPlaced: 0, bookingsMade: 0, ...extra,
});
let fetchMock: ReturnType<typeof vi.fn>;
const res = (status: number, body: unknown) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);

beforeEach(() => {
  db = [U('1', 'root@x.co', { roles: ['admin'] }), U('2', 'seller@x.co', { roles: ['seller'], products: 2 }), U('3', 'buyer@x.co', { orders: 1 }), U('4', 'empty@x.co')];
  impacts = {
    '2': I('seller@x.co', { roles: ['seller'], liveProducts: 12, draftProducts: 3, liveWorkshops: 2, bookingsOnLiveWorkshops: 5, ordersPlaced: 4, bookingsMade: 1 }),
    '3': I('buyer@x.co', { ordersPlaced: 1 }),
    '4': I('empty@x.co'),
  };
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (url === '/api/admin/users' && method === 'GET') return res(200, db);
    if (url === '/api/admin/users' && method === 'POST') {
      const b = JSON.parse(String(init!.body));
      if (db.some(u => u.email === b.email.toLowerCase())) return res(409, { error: 'User already exists.' });
      db = [...db, U('9', b.email.toLowerCase(), { roles: b.roles })]; return res(201, db[db.length - 1]);
    }
    const m = /^\/api\/admin\/users\/([^/]+)$/.exec(url);
    if (m && method === 'PATCH') { const i = db.findIndex(u => u.id === m[1]); db[i] = { ...db[i], ...JSON.parse(String(init!.body)) }; return res(200, db[i]); }
    if (m && method === 'DELETE') { db = db.filter(u => u.id !== m[1]); return res(200, { ok: true }); }
    const imp = /^\/api\/admin\/users\/([^/]+)\/impact$/.exec(url);
    if (imp && method === 'GET') { const v = impacts[imp[1]]; return v === 'fail' || !v ? res(500, { error: 'Could not load the impact.' }) : res(200, v); }
    const em = /^\/api\/admin\/users\/([^/]+)\/email$/.exec(url);
    if (em && method === 'POST') {
      const b = JSON.parse(String(init!.body));
      if (db.some(u => u.email === b.email && u.id !== em[1])) return res(409, { error: 'That email already belongs to another account.' });
      const i = db.findIndex(u => u.id === em[1]); db[i] = { ...db[i], email: b.email }; return res(200, db[i]);
    }
    if (/\/profile$/.test(url) && method === 'GET') return res(200, { userId: '2', displayName: 'Seller Studio', instagram: 'sellerstudio' });
    if (/\/profile$/.test(url) && method === 'PUT') return res(200, JSON.parse(String(init!.body)));
    return res(500, { error: 'unexpected ' + method + ' ' + url });
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });
const mount = () => render(<UsersAdmin initialUsers={[...db]} currentEmail="root@x.co" />);
const row = (email: string) => screen.getAllByTestId('user-row').find(r => within(r).queryByText(email, { exact: false }))!;

describe('UsersAdmin', () => {
  it('lists users with role badges, counts and "(you)"; the add form marks email as required', () => {
    mount();
    expect(screen.getAllByTestId('user-row')).toHaveLength(4);
    expect(within(row('seller@x.co')).getAllByText('seller').length).toBeGreaterThan(0);
    expect(within(row('seller@x.co')).getByText(/2 products/)).toBeTruthy();
    expect(within(row('root@x.co')).getByText(/\(you\)/)).toBeTruthy();
    const email = document.querySelector('input[type="email"]') as HTMLInputElement;
    expect(email.required).toBe(true);
    expect(email.parentElement!.querySelector(':scope > .lbl')).toBeTruthy();
  });
  it('adds a user with the chosen roles (many-to-many: seller + admin together), toasts and reloads', async () => {
    mount();
    fireEvent.change(document.querySelector('input[type="email"]')!, { target: { value: 'New@X.co' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'admin' })); // tick admin as well as the default seller
    fireEvent.click(screen.getByRole('button', { name: 'Add user' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/new@x\.co added/));
    const post = fetchMock.mock.calls.find(c => c[1]?.method === 'POST')!;
    expect(JSON.parse(post[1].body)).toEqual({ email: 'New@X.co', roles: ['seller', 'admin'] });
    await waitFor(() => expect(screen.getAllByTestId('user-row')).toHaveLength(5));
  });
  it('a duplicate shows a red toast and does not re-fetch the list', async () => {
    mount();
    fireEvent.change(document.querySelector('input[type="email"]')!, { target: { value: 'seller@x.co' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add user' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/already exists/));
    expect(fetchMock.mock.calls.filter(c => (c[1]?.method ?? 'GET') === 'GET')).toHaveLength(0);
  });
  it('a failed add keeps what you typed; a successful add clears the form', async () => {
    mount();
    const email = document.querySelector('input[type="email"]') as HTMLInputElement;
    fireEvent.change(email, { target: { value: 'seller@x.co' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add user' }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(email.value).toBe('seller@x.co');
    fireEvent.change(email, { target: { value: 'fresh@x.co' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add user' }));
    await waitFor(() => expect(email.value).toBe(''));
  });
  it('toggling a role PATCHes the full role set', async () => {
    mount();
    fireEvent.click(within(row('buyer@x.co')).getByRole('checkbox', { name: 'seller role for buyer@x.co' }));
    await waitFor(() => expect(fetchMock.mock.calls.some(c => c[0] === '/api/admin/users/3' && c[1]?.method === 'PATCH')).toBe(true));
    expect(JSON.parse(fetchMock.mock.calls.find(c => c[1]?.method === 'PATCH')![1].body)).toEqual({ roles: ['seller'] });
  });
  it('you cannot deactivate, delete or drop admin from yourself in the UI', () => {
    mount();
    const me = row('root@x.co');
    expect((within(me).getByRole('button', { name: /Deactivate root@x.co/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(me).getByRole('button', { name: /Delete root@x.co/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(me).getByRole('checkbox', { name: 'admin role for root@x.co' }) as HTMLInputElement).disabled).toBe(true);
  });
  it('the intro states the real difference between deactivate and delete, and nothing steers an owner away from Delete', () => {
    mount();
    expect(screen.getByText(/Deactivate is reversible and keeps their products and workshops visible; Delete hides them and frees the email\. Both dialogs show what changes first\./)).toBeTruthy();
    expect(within(row('seller@x.co')).getByRole('button', { name: /Delete seller@x.co/ }).getAttribute('title')).toBeNull();
    expect(document.body.textContent).not.toMatch(/instead of deleting|deactivate instead/i);
  });
  it('the Profile button loads the seller profile and saves through the admin endpoint', async () => {
    mount();
    fireEvent.click(within(row('seller@x.co')).getByRole('button', { name: /Edit profile of seller@x.co/ }));
    await screen.findByRole('dialog');
    expect((screen.getByLabelText(/^Display name/) as HTMLInputElement).value).toBe('Seller Studio');
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(fetchMock.mock.calls.some(c => c[0] === '/api/admin/users/2/profile' && c[1]?.method === 'PUT')).toBe(true);
  });
  it('the admin profile dialog offers the seller\'s own sign-in email, not the admin\'s', async () => {
    mount();
    fireEvent.click(within(row('seller@x.co')).getByRole('button', { name: /Edit profile of seller@x.co/ }));
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByRole('button', { name: /Use .*sign-in email/ }));
    expect((screen.getByLabelText(/^Public email/) as HTMLInputElement).value).toBe('seller@x.co');
  });
  it('users with no role have no Profile button', () => {
    mount();
    expect(within(row('buyer@x.co')).queryByRole('button', { name: /Edit profile/ })).toBeNull();
  });
});

describe('loaders', () => {
  const deferred = <T,>() => { let resolve!: (v: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; };
  const later = (status: number, body: unknown) => ({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);
  it('"Add user" shows a busy ring on its right while pending', async () => {
    mount();
    const post = deferred<Response>();
    fetchMock.mockImplementation((url: string, init?: RequestInit) => init?.method === 'POST' ? post.promise : res(200, db));
    fireEvent.change(document.querySelector('input[type="email"]')!, { target: { value: 'new@x.co' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add user' }));
    const btn = await screen.findByRole('button', { name: 'Add user' });
    await waitFor(() => expect(btn.getAttribute('aria-busy')).toBe('true'));
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    post.resolve(later(201, U('9', 'new@x.co')));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add user' }).getAttribute('aria-busy')).not.toBe('true'));
  });
  it('a role checkbox change shows the centred page loader', async () => {
    mount();
    const patch2 = deferred<Response>();
    fetchMock.mockImplementation((url: string, init?: RequestInit) => init?.method === 'PATCH' ? patch2.promise : res(200, db));
    fireEvent.click(within(row('buyer@x.co')).getByRole('checkbox', { name: 'seller role for buyer@x.co' }));
    await waitFor(() => expect(document.querySelector('.rr-page-loader')?.textContent).toContain('Updating roles'));
    patch2.resolve(later(200, db[2]));
    await waitFor(() => expect(document.querySelector('.rr-page-loader')).toBeNull());
  });
  it('opening a profile shows the page loader until the profile arrives', async () => {
    mount();
    const get = deferred<Response>();
    fetchMock.mockImplementation((url: string) => /profile$/.test(url) ? get.promise : res(200, db));
    fireEvent.click(within(row('seller@x.co')).getByRole('button', { name: /Edit profile of seller@x.co/ }));
    await waitFor(() => expect(document.querySelector('.rr-page-loader')?.textContent).toContain('Loading profile'));
    get.resolve(later(200, { userId: '2', displayName: 'Seller Studio' }));
    await screen.findByRole('dialog');
    expect(document.querySelector('.rr-page-loader')).toBeNull();
  });
  it('the dialog confirm button shows a busy ring and the dialog stays open until the request finishes', async () => {
    mount();
    const del = deferred<Response>();
    fetchMock.mockImplementation((url: string, init?: RequestInit) => init?.method === 'DELETE' ? del.promise : /impact$/.test(url) ? res(200, I('empty@x.co')) : res(200, db));
    fireEvent.click(within(row('empty@x.co')).getByRole('button', { name: /Delete empty@x.co/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(await within(dialog).findByLabelText(/Type empty@x.co to confirm/), { target: { value: 'empty@x.co' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Delete' }).getAttribute('aria-busy')).toBe('true'));
    expect((within(dialog).getByRole('button', { name: 'Delete' }) as HTMLButtonElement).disabled).toBe(true);
    del.resolve(later(200, { ok: true }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

});

describe('account dialogs', () => {
  const deferred = <T,>() => { let resolve!: (v: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; };
  const btn = (el: HTMLElement, name: string | RegExp) => within(el).getByRole('button', { name }) as HTMLButtonElement;
  const called = (method: string, url?: string) => fetchMock.mock.calls.some(c => (c[1]?.method ?? 'GET') === method && (url === undefined || c[0] === url));

  it('row shows Profile, Change email, Deactivate and Delete; the buttons for your own row are disabled', () => {
    mount();
    const r = row('seller@x.co');
    for (const name of [/Edit profile of seller@x.co/, /Change email of seller@x.co/, /Deactivate seller@x.co/, /Delete seller@x.co/]) expect(btn(r, name).disabled).toBe(false);
    const me = row('root@x.co');
    for (const name of [/Change email of root@x.co/, /Deactivate root@x.co/, /Delete root@x.co/]) expect(btn(me, name).disabled).toBe(true);
  });

  it('Change email: dialog shows the current email, says the person is signed out and keeps roles and products and that the old email becomes free, that the public email changes only if it was the login email and that the new address must be a Google account; Change email stays disabled until a valid new email is typed; confirm sends POST /email with the lower-cased trimmed address and the list shows the new email; a 409 shows the server message in the dialog and keeps it open', async () => {
    mount();
    fireEvent.click(btn(row('seller@x.co'), /Change email of seller@x.co/));
    const dialog = await screen.findByRole('dialog');
    const text = dialog.textContent!;
    expect(text).toContain('seller@x.co');
    expect(text).toMatch(/signed out now/i);
    expect(text).toMatch(/keep(s)? their roles and products/i);
    expect(text).toMatch(/old email .*free/i);
    expect(text).toMatch(/new empty account/i);
    expect(text).toContain('If their public email was their login email, it changes too.');
    expect(text).toContain('The new address must be a Google account.');
    expect(text).not.toMatch(/public email on their profile follows/i);
    expect(called('GET', '/api/admin/users/2/impact')).toBe(false);
    const input = within(dialog).getByLabelText(/New email/) as HTMLInputElement;
    expect(input.type).toBe('email');
    expect(input.required).toBe(true);
    expect(input.parentElement!.querySelector(':scope > .lbl')).toBeTruthy();
    const confirm = btn(dialog, 'Change email');
    expect(confirm.disabled).toBe(true);
    fireEvent.change(input, { target: { value: 'not-an-email' } });
    expect(confirm.disabled).toBe(true);
    // a 409 keeps the dialog open and shows the server's message inside it
    fireEvent.change(input, { target: { value: '  BUYER@x.co ' } });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toBe('That email already belongs to another account.'));
    expect(screen.getByRole('dialog')).toBe(dialog);
    fireEvent.change(input, { target: { value: '  Asha.New@X.co ' } });
    fireEvent.click(btn(dialog, 'Change email'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const posts = fetchMock.mock.calls.filter(c => c[0] === '/api/admin/users/2/email' && c[1]?.method === 'POST');
    expect(JSON.parse(posts[posts.length - 1][1].body)).toEqual({ email: 'asha.new@x.co' });
    await waitFor(() => expect(screen.getByText('asha.new@x.co')).toBeTruthy());
    expect(screen.getByRole('status').textContent).toMatch(/asha\.new@x\.co/);
  });

  it('Deactivate: the dialog shows a loader while the impact loads and the confirm button is disabled until it has; then it lists live products and live workshops (and says they stay visible), says the person is signed out now and that Activate restores access; confirm sends PATCH { active: false }', async () => {
    mount();
    const imp = deferred<Response>();
    const base = fetchMock.getMockImplementation() as (url: string, init?: RequestInit) => Promise<Response>;
    fetchMock.mockImplementation((url: string, init?: RequestInit) => /impact$/.test(url) ? imp.promise : base(url, init));
    fireEvent.click(btn(row('seller@x.co'), /Deactivate seller@x.co/));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('status').textContent).toMatch(/Loading/);
    expect(btn(dialog, 'Deactivate').disabled).toBe(true);
    expect(called('GET', '/api/admin/users/2/impact')).toBe(true);
    imp.resolve({ ok: true, status: 200, json: () => Promise.resolve(impacts['2']) } as Response);
    await waitFor(() => expect(btn(dialog, 'Deactivate').disabled).toBe(false));
    const text = dialog.textContent!;
    expect(text).toMatch(/12 live products/);
    expect(text).toMatch(/2 live workshops/);
    expect(text).toMatch(/stay visible/i);
    expect(text).toMatch(/signed out now/i);
    expect(text).toMatch(/Activate restores/i);
    expect(text).toMatch(/backup/i);
    fireEvent.click(btn(dialog, 'Deactivate'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(JSON.parse(fetchMock.mock.calls.find(c => c[0] === '/api/admin/users/2' && c[1]?.method === 'PATCH')![1].body)).toEqual({ active: false });
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/seller@x\.co deactivated/));
  });

  it('Activate sends { active: true } after a short confirmation, with no impact request', async () => {
    db[3] = { ...db[3], active: false };
    mount();
    fireEvent.click(btn(row('empty@x.co'), /Activate empty@x.co/));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toMatch(/empty@x\.co/);
    expect(called('PATCH')).toBe(false);
    fireEvent.click(btn(dialog, 'Activate'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(JSON.parse(fetchMock.mock.calls.find(c => c[1]?.method === 'PATCH')![1].body)).toEqual({ active: true });
    expect(fetchMock.mock.calls.some(c => /impact$/.test(c[0]))).toBe(false);
  });

  it('a dialog for a protected person (protectedReason set) shows the reason text and has no confirm button', async () => {
    impacts['2'] = I('seller@x.co', { roles: ['admin'], protectedReason: 'bootstrap admin' });
    impacts['3'] = I('buyer@x.co', { roles: ['admin'], protectedReason: 'last active admin' });
    mount();
    fireEvent.click(btn(row('seller@x.co'), /Delete seller@x.co/));
    let dialog = await screen.findByRole('dialog');
    await within(dialog).findByText(/Bootstrap admins \(ADMIN_EMAILS\) cannot be deleted/);
    expect(within(dialog).queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(within(dialog).queryByLabelText(/to confirm/)).toBeNull();
    fireEvent.click(btn(dialog, 'Cancel'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(btn(row('buyer@x.co'), /Deactivate buyer@x.co/));
    dialog = await screen.findByRole('dialog');
    await within(dialog).findByText(/At least one active admin is required/);
    expect(within(dialog).queryByRole('button', { name: 'Deactivate' })).toBeNull();
  });

  it('a failed impact request shows an error and no confirm button', async () => {
    impacts['4'] = 'fail';
    mount();
    fireEvent.click(btn(row('empty@x.co'), /Delete empty@x.co/));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toMatch(/Could not load the impact/));
    expect(within(dialog).queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(btn(dialog, 'Cancel')).toBeTruthy();
  });

  it('Delete: after the impact loads the dialog shows live and draft products, live workshops, bookings on them, the orders and bookings the person made, says live products and workshops are hidden, attendees are NOT notified (the admin should contact them first), the email is freed and a backup is kept; the confirm button is disabled until the user\'s email is typed (case and surrounding spaces ignored); confirm sends DELETE and the row leaves the list', async () => {
    mount();
    fireEvent.click(btn(row('seller@x.co'), /Delete seller@x.co/));
    const dialog = await screen.findByRole('dialog');
    const typed = await within(dialog).findByLabelText(/Type seller@x.co to confirm/) as HTMLInputElement;
    const text = dialog.textContent!;
    expect(text).toMatch(/12 live products/);
    expect(text).toMatch(/3 drafts/);
    expect(text).toMatch(/2 live workshops/);
    expect(text).toMatch(/5 bookings on those workshops/);
    expect(text).toMatch(/Orders \(4\)/);
    expect(text).toMatch(/bookings \(1\) they made/);
    expect(text).toMatch(/are hidden/);
    expect(text).toMatch(/Attendees are NOT told/);
    expect(text).toMatch(/contact them yourself first/i);
    expect(text).toMatch(/email is freed/i);
    expect(text).toMatch(/sign up again as a new person/i);
    expect(text).toMatch(/backup/i);
    const confirm = btn(dialog, 'Delete');
    expect(confirm.disabled).toBe(true);
    fireEvent.change(typed, { target: { value: 'seller@x.c' } });
    expect(confirm.disabled).toBe(true);
    fireEvent.change(typed, { target: { value: '  SELLER@X.co  ' } });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(called('DELETE', '/api/admin/users/2')).toBe(true);
    await waitFor(() => expect(screen.getAllByTestId('user-row')).toHaveLength(3));
    expect(screen.queryByText('seller@x.co')).toBeNull();
    expect(screen.getByRole('status').textContent).toMatch(/Deleted seller@x\.co/);
  });

  it('Escape and Cancel close a dialog without calling the API', async () => {
    mount();
    const opener = btn(row('empty@x.co'), /Change email of empty@x.co/);
    opener.focus();
    fireEvent.click(opener);
    let dialog = await screen.findByRole('dialog');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(opener);
    fireEvent.click(btn(row('empty@x.co'), /Delete empty@x.co/));
    dialog = await screen.findByRole('dialog');
    await within(dialog).findByLabelText(/Type empty@x.co to confirm/);
    fireEvent.click(btn(dialog, 'Cancel'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(btn(row('seller@x.co'), /Deactivate seller@x.co/));
    dialog = await screen.findByRole('dialog');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(called('DELETE') || called('PATCH') || called('POST')).toBe(false);
  });
});

describe('UsersAdmin analytics switch', () => {
  it('shows an Analytics switch on seller rows only', () => {
    mount();
    expect(within(row('seller@x.co')).getByRole('switch', { name: 'Analytics for seller@x.co' })).toBeTruthy();
    for (const e of ['root@x.co', 'buyer@x.co', 'empty@x.co']) expect(within(row(e)).queryByRole('switch')).toBeNull();
  });
  it('reflects analyticsAccess; every seller row has the View analytics link, switch on or off, and nobody else does', () => {
    db[1] = { ...db[1], analyticsAccess: true };
    db.push(U('5', 'second@x.co', { roles: ['seller'] }));
    mount();
    expect(within(row('seller@x.co')).getByRole('switch', { name: 'Analytics for seller@x.co' }).getAttribute('aria-checked')).toBe('true');
    expect(within(row('seller@x.co')).getByRole('link', { name: /View analytics/ }).getAttribute('href')).toBe('/dashboard/analysis?seller=2');
    expect(within(row('second@x.co')).getByRole('switch', { name: 'Analytics for second@x.co' }).getAttribute('aria-checked')).toBe('false');
    expect(within(row('second@x.co')).getByRole('link', { name: /View analytics/ }).getAttribute('href')).toBe('/dashboard/analysis?seller=5');
    for (const e of ['root@x.co', 'buyer@x.co', 'empty@x.co']) expect(within(row(e)).queryByRole('link', { name: /View analytics/ })).toBeNull();
  });
  it('toggling sends PATCH {analyticsAccess}, is disabled and aria-busy while it runs, then shows the new state', async () => {
    mount();
    const sw = () => within(row('seller@x.co')).getByRole('switch', { name: 'Analytics for seller@x.co' });
    fireEvent.click(sw());
    expect(sw().hasAttribute('disabled')).toBe(true);
    expect(sw().getAttribute('aria-busy')).toBe('true');
    await waitFor(() => expect(sw().getAttribute('aria-checked')).toBe('true'));
    await waitFor(() => expect(sw().hasAttribute('disabled')).toBe(false));
    const patch = fetchMock.mock.calls.find(c => c[1]?.method === 'PATCH')!;
    expect(patch[0]).toBe('/api/admin/users/2');
    expect(JSON.parse(patch[1].body)).toEqual({ analyticsAccess: true });
    expect(within(row('seller@x.co')).getByRole('link', { name: /View analytics/ })).toBeTruthy(); // there before the switch was turned on, and still there
  });
  it('rolls back and shows the error when the request fails', async () => {
    mount();
    const sw = () => within(row('seller@x.co')).getByRole('switch', { name: 'Analytics for seller@x.co' });
    fetchMock.mockImplementationOnce(async () => res(400, { error: 'Only sellers can have analytics access.' }));
    fireEvent.click(sw());
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/Only sellers can have analytics access/));
    expect(sw().getAttribute('aria-checked')).toBe('false');
    expect(sw().hasAttribute('disabled')).toBe(false);
    expect(within(row('seller@x.co')).getByRole('link', { name: /View analytics/ })).toBeTruthy(); // the admin preview does not depend on the switch
  });
});
