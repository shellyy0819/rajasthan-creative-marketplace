// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const nav = vi.hoisted(() => ({ path: '/' }));
const auth = vi.hoisted(() => ({ value: { data: null as unknown, status: 'unauthenticated' } }));
const ga = vi.hoisted(() => ({ gaEvent: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.path }));
vi.mock('next-auth/react', () => ({ useSession: () => auth.value }));
vi.mock('next/link', () => ({ default: ({ href, children, prefetch: _p, ...r }: { href: string; children: React.ReactNode; prefetch?: boolean }) => <a href={href} {...r}>{children}</a> }));
vi.mock('@/lib/analytics', () => ga);
import { EngagementPopup } from '@/components/EngagementPopup';

const MEMORY = 'craftofy:popup';
const events = () => ga.gaEvent.mock.calls.map(c => [c[0], c[1]]);
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const dialog = () => screen.queryByRole('dialog');
const signedIn = (role: string, name = 'Anika Rao') => { auth.value = { data: { user: { name, role } }, status: 'authenticated' }; };

beforeEach(() => {
  vi.useFakeTimers({ now: 1_800_000_000_000 });
  nav.path = '/'; auth.value = { data: null, status: 'unauthenticated' };
  localStorage.clear(); sessionStorage.clear(); ga.gaEvent.mockClear(); document.body.replaceChildren();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const open = (path = '/', props: { workshopsActive?: boolean } = {}) => { nav.path = path; const r = render(<EngagementPopup {...props} />); wait(20_000); return r; };

describe('when it appears', () => {
  it('on the first page of a visit, only after 20 seconds', () => {
    nav.path = '/'; render(<EngagementPopup />);
    wait(19_999); expect(dialog()).toBeNull();
    wait(1); expect(dialog()).not.toBeNull();
    expect(screen.getByRole('heading', { name: 'Interested in a workshop?' })).toBeTruthy();
    expect(events()).toEqual([['popup_view', { popup_id: 'workshops', audience: 'visitor', trigger: 'timer' }]]);
  });
  it('on the second page of a visit, two seconds after arriving', () => {
    nav.path = '/'; const r = render(<EngagementPopup />);
    wait(5_000);
    nav.path = '/products'; r.rerender(<EngagementPopup />);
    wait(1_999); expect(dialog()).toBeNull();
    wait(1); expect(dialog()).not.toBeNull();
    expect(events()).toEqual([['popup_view', { popup_id: 'workshops', audience: 'visitor', trigger: 'second_page' }]]);
  });
  it('not on a page where the person is already busy', () => {
    open('/workshops'); expect(dialog()).toBeNull();
    expect(events()).toEqual([]);
  });
  it('not before it is known whether the person is signed in', () => {
    auth.value = { data: null, status: 'loading' };
    open(); expect(dialog()).toBeNull();
  });
  it('never to a seller or an admin', () => {
    signedIn('seller'); open(); expect(dialog()).toBeNull();
    cleanup(); signedIn('admin'); open(); expect(dialog()).toBeNull();
  });
  it('welcomes a signed-in customer by first name', () => {
    signedIn('customer'); open();
    expect(screen.getByRole('heading', { name: 'Welcome back, Anika' })).toBeTruthy();
    expect(events()[0]).toEqual(['popup_view', { popup_id: 'customer_welcome', audience: 'customer', trigger: 'timer' }]);
  });
  it('stays away for seven days after it was dealt with', () => {
    localStorage.setItem(MEMORY, JSON.stringify({ until: Date.now() + 60_000, last: 'workshops' }));
    open(); expect(dialog()).toBeNull();
  });
  it('once per visit: a second mount in the same visit stays quiet', () => {
    const r = open(); expect(dialog()).not.toBeNull();
    r.unmount(); render(<EngagementPopup />); wait(30_000);
    expect(dialog()).toBeNull();
    expect(events()).toHaveLength(1);
  });
  it('waits for the cookie banner or another dialog to be answered, then appears', () => {
    const banner = document.createElement('div'); banner.className = 'cookie-banner'; document.body.appendChild(banner);
    open(); wait(5_000); expect(dialog()).toBeNull();
    banner.remove(); wait(1_000); expect(dialog()).not.toBeNull();
  });
});

describe('closing it', () => {
  it.each([
    ['Escape', () => fireEvent.keyDown(document, { key: 'Escape' }), 'escape'],
    ['the backdrop', () => fireEvent.click(dialog()!.parentElement!), 'backdrop'],
    ['No thanks', () => fireEvent.click(screen.getByRole('button', { name: 'No thanks' })), 'no_thanks'],
  ])('%s closes it, says how, and starts the quiet week', (_n, act1, method) => {
    open(); ga.gaEvent.mockClear();
    act(() => { act1(); });
    expect(dialog()).toBeNull();
    expect(events()).toEqual([['popup_dismiss', { popup_id: 'workshops', method }]]);
    expect(JSON.parse(localStorage.getItem(MEMORY)!)).toEqual({ until: Date.now() + 7 * 86_400_000, last: 'workshops' });
  });
  it('has no close icon: No thanks, Escape and the backdrop are the ways out', () => {
    open();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    expect(document.querySelector('.popup-close')).toBeNull();
    expect(screen.getByRole('button', { name: 'No thanks' })).toBeTruthy();
  });
  it('a click inside the card does not close it', () => {
    open(); fireEvent.click(screen.getByRole('heading', { name: 'Interested in a workshop?' }));
    expect(dialog()).not.toBeNull();
  });
});

describe('the buttons', () => {
  it('See upcoming workshops is a link, reports which button, and starts the quiet week', () => {
    open(); ga.gaEvent.mockClear();
    const link = screen.getByRole('link', { name: 'See upcoming workshops' });
    expect(link.getAttribute('href')).toBe('/workshops');
    fireEvent.click(link);
    expect(events()).toEqual([['popup_cta_click', { popup_id: 'workshops', cta: 'see_workshops' }]]);
    expect(dialog()).toBeNull();
    expect(JSON.parse(localStorage.getItem(MEMORY)!).last).toBe('workshops');
  });
  it('Host a workshop reports its own id', () => {
    open(); ga.gaEvent.mockClear();
    fireEvent.click(screen.getByRole('link', { name: 'Host a workshop' }));
    expect(events()).toEqual([['popup_cta_click', { popup_id: 'workshops', cta: 'host_workshop' }]]);
  });
  it('the maker invite sends a visitor to /sell', () => {
    open('/about');
    expect(screen.getByRole('link', { name: 'Open your stall' }).getAttribute('href')).toBe('/sell');
  });
});

describe('when no workshop is on', () => {
  it('hosting one is the main button on top, focused first, and seeing workshops is the quieter one below', () => {
    open('/', { workshopsActive: false });
    const links = screen.getAllByRole('link').filter(a => a.classList.contains('popup-cta'));
    expect(links.map(a => a.textContent)).toEqual(['Host a workshop', 'See upcoming workshops']);
    expect(links[0].classList.contains('primary')).toBe(true);
    expect(links[1].classList.contains('outline')).toBe(true);
    expect(document.activeElement).toBe(links[0]);
  });
  it('asks about hosting in the headline, and the dialog is named by it', () => {
    open('/', { workshopsActive: false });
    expect(screen.getByRole('dialog', { name: 'Want to host a workshop?' })).toBeTruthy();
    expect(screen.getByText(/we will help you get it listed/i)).toBeTruthy();
  });
  it('the click still reports the button that was pressed, by its own id', () => {
    open('/', { workshopsActive: false }); ga.gaEvent.mockClear();
    fireEvent.click(screen.getByRole('link', { name: 'Host a workshop' }));
    expect(events()).toEqual([['popup_cta_click', { popup_id: 'workshops', cta: 'host_workshop' }]]);
  });
  it('with workshops on (or not known) the usual order stays', () => {
    open('/', { workshopsActive: true });
    expect(screen.getAllByRole('link').filter(a => a.classList.contains('popup-cta')).map(a => a.textContent)).toEqual(['See upcoming workshops', 'Host a workshop']);
    cleanup(); sessionStorage.clear(); open();
    expect(screen.getAllByRole('link').filter(a => a.classList.contains('popup-cta'))[0].textContent).toBe('See upcoming workshops');
  });
});

describe('keyboard and screen readers', () => {
  it('names the dialog by its heading, focuses the main button, and gives focus back on close', () => {
    nav.path = '/'; const before = document.createElement('button'); document.body.appendChild(before); before.focus();
    render(<EngagementPopup />); wait(20_000);
    expect(screen.getByRole('dialog', { name: 'Interested in a workshop?' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'See upcoming workshops' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.activeElement).toBe(before);
  });
  it('keeps Tab inside the dialog, both ways', () => {
    open();
    const first = screen.getByRole('link', { name: 'See upcoming workshops' }), last = screen.getByRole('button', { name: 'No thanks' });
    last.focus(); fireEvent.keyDown(dialog()!, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    first.focus(); fireEvent.keyDown(dialog()!, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });
  it('hides the decorative awning from screen readers', () => {
    open(); expect(document.querySelector('.mc-awning')!.getAttribute('aria-hidden')).toBe('true');
  });
});
