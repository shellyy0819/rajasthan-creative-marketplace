// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act, within } from '@testing-library/react';

vi.mock('@/components/onboarding/LogoUpload', () => ({
  LogoUpload: ({ onChange }: { onChange: (u: string) => void }) => <button type="button" onClick={() => onChange('https://cdn.example.com/logos/me.png')}>pick logo</button>,
}));
import { ProfileView } from '@/components/ProfileView';
import type { ContactMethod, SellerProfile } from '@/lib/types';

const P: SellerProfile = { userId: 'u', displayName: 'Meera Pottery', category: 'Pottery', city: 'Kota', bio: 'Hand-thrown mugs.', publicEmail: 'm@x.co', publicPhone: '9876543210', instagram: '@meera', contactMethods: ['whatsapp', 'instagram'], onboardedAt: '2026-11-01T00:00:00Z' };
const res = (status: number, body: unknown) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);
let fetchMock: ReturnType<typeof vi.fn>;
const onLogoSaved = vi.fn(), onClose = vi.fn();
const open = (p: SellerProfile = P) => render(<ProfileView profile={p} onLogoSaved={onLogoSaved} onClose={onClose} />);
beforeEach(() => { onLogoSaved.mockReset(); onClose.mockReset(); fetchMock = vi.fn(() => res(200, { ...P, logoUrl: 'https://cdn.example.com/logos/me.png' })); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('ProfileView', () => {
  it('shows the details as text with no lock note and no editable fields or save-profile button', () => {
    open();
    expect(screen.queryByText(/details are locked/)).toBeNull();
    for (const t of ['Meera Pottery', 'Pottery', 'Kota', 'Hand-thrown mugs.', 'm@x.co', '9876543210', '@meera', 'WhatsApp, Instagram']) expect(screen.getByText(t)).toBeTruthy();
    expect(document.querySelectorAll('input, textarea, select')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Save profile' })).toBeNull();
  });
  it('with a stored logo it shows it and offers no upload', () => {
    open({ ...P, logoUrl: 'https://cdn.example.com/logos/me.png' });
    expect((screen.getByAltText('Your logo') as HTMLImageElement).src).toBe('https://cdn.example.com/logos/me.png');
    expect(screen.queryByText('pick logo')).toBeNull();
  });
  it('without a logo it offers an upload; Save logo stays off until one is picked, then PUTs only the logo', async () => {
    open();
    const save = screen.getByRole('button', { name: 'Save logo' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(screen.getByText('pick logo'));
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(onLogoSaved).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/profile/logo');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body)).toEqual({ logoUrl: 'https://cdn.example.com/logos/me.png' });
  });
  it('shows the server message when saving the logo fails and lets the seller retry', async () => {
    fetchMock.mockImplementationOnce(() => res(400, { error: 'Upload your logo.' }));
    open();
    fireEvent.click(screen.getByText('pick logo'));
    fireEvent.click(screen.getByRole('button', { name: 'Save logo' }));
    expect(await screen.findByText('Upload your logo.')).toBeTruthy();
    expect(onLogoSaved).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Save logo' }) as HTMLButtonElement).disabled).toBe(false);
  });
  it('links to the seller\'s public page when they have one, and explains when they do not', () => {
    const r = render(<ProfileView profile={P} publicPageHref="/artists/meera-pottery-1a2b3c4d" onLogoSaved={onLogoSaved} onClose={onClose} />);
    expect(screen.getByRole('link', { name: /View my public page/ }).getAttribute('href')).toBe('/artists/meera-pottery-1a2b3c4d');
    r.unmount();
    open();
    expect(screen.queryByRole('link', { name: /View my public page/ })).toBeNull();
    expect(screen.getByText('Your public page appears once your first product is approved.')).toBeTruthy();
  });
  it('Close and Escape close it', () => {
    open();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe('My profile on the posts page', () => {
  it('an onboarded seller sees My profile and gets the read-only view; an onboarded admin still gets the edit form', async () => {
    const { PostsAdmin } = await import('@/components/PostsAdmin');
    const common = { initialProducts: [], initialArtists: [], categories: ['Pottery'], workshops: [], sellers: [], me: { name: 'M', email: 'm@x.co' } } as unknown as Omit<React.ComponentProps<typeof PostsAdmin>, 'role' | 'profile'>;
    const locked = { ...P, logoUrl: 'https://cdn.example.com/logos/me.png' };
    const r = render(<PostsAdmin {...common} role="seller" profile={locked} />);
    act(() => { window.dispatchEvent(new Event('craftofy:open-profile')); });
    expect(screen.getByText('Meera Pottery')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save profile' })).toBeNull();
    r.unmount();
    render(<PostsAdmin {...common} role="admin" profile={locked} />);
    act(() => { window.dispatchEvent(new Event('craftofy:open-profile')); });
    expect(screen.getByRole('button', { name: 'Save profile' })).toBeTruthy();
  });
  it('the page header has no My profile button (it lives in the account menu); ?profile=1 opens it', async () => {
    const { PostsAdmin } = await import('@/components/PostsAdmin');
    const common = { initialProducts: [], initialArtists: [], categories: ['Pottery'], workshops: [], sellers: [], me: { name: 'M', email: 'm@x.co' } } as unknown as Omit<React.ComponentProps<typeof PostsAdmin>, 'role' | 'profile'>;
    const r = render(<PostsAdmin {...common} role="seller" profile={P} />);
    expect(screen.queryByRole('button', { name: 'My profile' })).toBeNull();
    r.unmount();
    render(<PostsAdmin {...common} role="seller" profile={P} openProfile />);
    expect(screen.getByText('Meera Pottery')).toBeTruthy();
  });
});

// ---- what customers see, and changing the emails ----
import { publicPhoneOf, publicWhatsappOf } from '@/db/mappers';
const section = (name: RegExp) => within(screen.getByRole('region', { name }));
const jsonRes = (body: unknown, status = 200) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);
const onEmailSaved = vi.fn();
const openWith = (p: SellerProfile = P, extra: Partial<React.ComponentProps<typeof ProfileView>> = {}) =>
  render(<ProfileView profile={p} accountEmail="meera@gmail.com" onLogoSaved={onLogoSaved} onEmailSaved={onEmailSaved} onClose={onClose} {...extra} />);

describe('ProfileView: what customers see', () => {
  beforeEach(() => onEmailSaved.mockReset());
  it('splits the details into what customers see and what only the seller and Craftofy see', () => {
    openWith();
    const pub = section(/shown to customers/i), priv = section(/only you and craftofy/i);
    expect(pub.getByText('m@x.co')).toBeTruthy();
    expect(pub.getByText('@meera')).toBeTruthy();
    expect(pub.getByText('Hand-thrown mugs.')).toBeTruthy();
    expect(pub.getByText('Kota')).toBeTruthy();
    expect(priv.getByText('meera@gmail.com')).toBeTruthy(); // the Google account email
    expect(screen.getAllByText('m@x.co')).toHaveLength(1); // each fact once
  });
  it('shows the phone to customers only while Phone is a chosen contact method, and says why when it is not', () => {
    openWith();
    expect(section(/shown to customers/i).queryByText('9876543210')).toBeNull();
    expect(section(/only you and craftofy/i).getByText('9876543210')).toBeTruthy();
    expect(section(/only you and craftofy/i).getByText(/not one of your contact methods/i)).toBeTruthy();
    cleanup();
    openWith({ ...P, contactMethods: ['phone'] });
    expect(section(/shown to customers/i).getByText('9876543210')).toBeTruthy();
  });
  it('shows WhatsApp to customers only while WhatsApp is chosen; website and category are never public', () => {
    openWith({ ...P, whatsapp: '9811111111', website: 'https://meera.in', contactMethods: ['instagram'] });
    expect(section(/shown to customers/i).queryByText('9811111111')).toBeNull();
    expect(section(/only you and craftofy/i).getByText('9811111111')).toBeTruthy();
    expect(section(/only you and craftofy/i).getByText('https://meera.in')).toBeTruthy();
    expect(section(/only you and craftofy/i).getByText('Pottery')).toBeTruthy();
    expect(section(/shown to customers/i).queryByText('Pottery')).toBeNull();
    cleanup();
    openWith({ ...P, whatsapp: '9811111111', contactMethods: ['whatsapp'] });
    expect(section(/shown to customers/i).getByText('9811111111')).toBeTruthy();
  });
  it('agrees with the rules the public pages use', () => {
    for (const methods of [[], ['phone'], ['whatsapp'], ['instagram']] as ContactMethod[][]) {
      cleanup();
      openWith({ ...P, publicPhone: '9876543210', whatsapp: '9811111111', contactMethods: methods });
      const pub = section(/shown to customers/i);
      expect(!!pub.queryByText('9876543210')).toBe(!!publicPhoneOf('9876543210', methods));
      expect(!!pub.queryByText('9811111111')).toBe(!!publicWhatsappOf('9811111111', methods));
    }
  });
  it('lists a private email only once it is set; until then it offers to add one', () => {
    openWith();
    expect(section(/only you and craftofy/i).getByText('Not set')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add private email' })).toBeTruthy();
    cleanup();
    openWith({ ...P, privateEmail: 'home@meera.in' });
    expect(section(/only you and craftofy/i).getByText('home@meera.in')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Change private email' })).toBeTruthy();
    expect(screen.queryByText('Not set')).toBeNull();
  });
});

describe('ProfileView: changing an email with a code', () => {
  beforeEach(() => onEmailSaved.mockReset());
  const startPublic = async () => {
    fetchMock.mockImplementation((url: string) => jsonRes(url.endsWith('/request') ? { sentTo: 'shop@meera.in' } : { ...P, publicEmail: 'shop@meera.in' }));
    openWith();
    fireEvent.click(screen.getByRole('button', { name: 'Change public email' }));
    fireEvent.change(screen.getByLabelText('New public email'), { target: { value: ' Shop@Meera.in ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    await screen.findByText(/sent a 6-digit code to shop@meera\.in/i);
  };
  it('asks for the new address, mails a code to it, then confirms the code and reports the saved profile', async () => {
    await startPublic();
    expect(fetchMock).toHaveBeenCalledWith('/api/profile/email/request', expect.objectContaining({ method: 'POST', body: JSON.stringify({ kind: 'public', email: 'shop@meera.in' }) }));
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(onEmailSaved).toHaveBeenCalledWith({ ...P, publicEmail: 'shop@meera.in' }, 'public'));
    expect(fetchMock).toHaveBeenLastCalledWith('/api/profile/email/confirm', expect.objectContaining({ body: JSON.stringify({ kind: 'public', code: '123456' }) }));
  });
  it('does not call the server for an address that is not an email, and shows the problem', () => {
    openWith();
    fireEvent.click(screen.getByRole('button', { name: 'Change public email' }));
    fireEvent.change(screen.getByLabelText('New public email'), { target: { value: 'nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    expect(screen.getByRole('alert').textContent).toMatch(/valid email/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('shows the server message for a wrong code and stays on the code step', async () => {
    await startPublic();
    fetchMock.mockImplementation(() => jsonRes({ error: 'That code is not right. Check the email and try again.' }, 400));
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/not right/);
    expect(onEmailSaved).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Code')).toBeTruthy();
  });
  it('keeps Confirm off until the code is six digits, and can send the code again or go back', async () => {
    await startPublic();
    const confirm = screen.getByRole('button', { name: 'Confirm' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: '12ab' } });
    expect(confirm.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Send again' }));
    await waitFor(() => expect(fetchMock.mock.calls.filter(c => c[0] === '/api/profile/email/request')).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: 'Use a different email' }));
    expect(screen.getByLabelText('New public email')).toBeTruthy();
  });
  it('the private email uses the same flow with kind private', async () => {
    fetchMock.mockImplementation((url: string) => jsonRes(url.endsWith('/request') ? { sentTo: 'home@meera.in' } : { ...P, privateEmail: 'home@meera.in' }));
    openWith();
    fireEvent.click(screen.getByRole('button', { name: 'Add private email' }));
    fireEvent.change(screen.getByLabelText('New private email'), { target: { value: 'home@meera.in' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    await screen.findByText(/sent a 6-digit code to home@meera\.in/i);
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: '654321' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(onEmailSaved).toHaveBeenCalledWith({ ...P, privateEmail: 'home@meera.in' }, 'private'));
  });
  it('Cancel closes the panel without any request', () => {
    openWith();
    fireEvent.click(screen.getByRole('button', { name: 'Change public email' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('New public email')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('Escape closes the panel first, and the whole dialog only when no panel is open', () => {
    openWith();
    fireEvent.click(screen.getByRole('button', { name: 'Change public email' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByLabelText('New public email')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});
