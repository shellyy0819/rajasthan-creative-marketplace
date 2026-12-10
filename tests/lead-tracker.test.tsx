// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';

const nav = vi.hoisted(() => ({ path: '/', search: '' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.path, useSearchParams: () => new URLSearchParams(nav.search) }));
import { LeadTracker } from '@/components/LeadTracker';

const fetchMock = vi.fn();
const calls = () => fetchMock.mock.calls.map(([url, init]) => ({ url, body: JSON.parse((init as RequestInit).body as string) }));
const visit = (path: string, search: string, host = 'www.example.com', dashboardHost?: string) => {
  nav.path = path; nav.search = search;
  Object.defineProperty(window, 'location', { value: new URL(`https://${host}${path}${search ? '?' + search : ''}`), writable: true });
  return render(<LeadTracker dashboardHost={dashboardHost} />);
};

beforeEach(() => { sessionStorage.clear(); fetchMock.mockReset(); fetchMock.mockResolvedValue(new Response(null, { status: 204 })); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('LeadTracker', () => {
  it('sends every query param of a marketing link on the home page', () => {
    visit('/', 'marketing_source=insta&type=friend');
    expect(calls()).toEqual([{ url: '/api/leads', body: { path: '/', params: { marketing_source: 'insta', type: 'friend' } } }]);
  });
  it('works on /workshops and with keys it has never seen', () => {
    visit('/workshops', 'marketing_source=insta&campaign=diwali&ref=asha');
    expect(calls()[0].body).toEqual({ path: '/workshops', params: { marketing_source: 'insta', campaign: 'diwali', ref: 'asha' } });
  });
  it('sends repeated keys as a list and keeps encoded values', () => {
    visit('/', 'marketing_source=%22insta%22&tag=a&tag=b');
    expect(calls()[0].body.params).toEqual({ marketing_source: '"insta"', tag: ['a', 'b'] });
  });
  it('sends nothing without marketing_source', () => {
    visit('/workshops', 'city=jaipur&host=1');
    visit('/', '');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each(['/trending', '/categories', '/categories/pottery', '/cities/jaipur', '/states/rajasthan', '/workshops/block-printing', '/products/blue-vase'])('sends the real path from %s', path => {
    visit(path, 'marketing_source=insta&type=friend');
    expect(calls()).toEqual([{ url: '/api/leads', body: { path, params: { marketing_source: 'insta', type: 'friend' } } }]);
  });
  it.each(['/about', '/contact', '/signin', '/dashboard', '/dashboard/posts', '/admin', '/fair', '/sell', '/artists/asha'])('sends nothing on %s', path => {
    visit(path, 'marketing_source=insta');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('moving to another tracked page with the link still in the URL sends again for that page', () => {
    visit('/products/a', 'marketing_source=insta');
    visit('/products/b', 'marketing_source=insta');
    expect(calls().map(c => c.body.path)).toEqual(['/products/a', '/products/b']);
  });
  it('sends nothing on the dashboard host, even at /', () => {
    visit('/', 'marketing_source=insta', 'dashboard.example.com', 'dashboard.example.com');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('sends the same link once per tab session, a different link again', () => {
    const a = visit('/', 'marketing_source=insta'); a.unmount();
    visit('/', 'marketing_source=insta');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    visit('/', 'marketing_source=facebook');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it('a failing request never breaks the page', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    expect(() => visit('/', 'marketing_source=insta')).not.toThrow();
    await Promise.resolve();
  });
});

describe('LeadTracker bundling', () => {
  it('imports only the database-free lead-config, never lib/leads (which pulls postgres into the browser bundle)', async () => {
    const src = (await import('node:fs')).readFileSync('src/components/LeadTracker.tsx', 'utf8');
    expect(src).toMatch(/from '@\/lib\/lead-config'/);
    expect(src).not.toMatch(/from '@\/lib\/leads'/);
  });
});
