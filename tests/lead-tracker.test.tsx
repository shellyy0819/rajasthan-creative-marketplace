// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';

const nav = vi.hoisted(() => ({ path: '/', search: '' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.path, useSearchParams: () => new URLSearchParams(nav.search) }));
import { LeadTracker } from '@/components/LeadTracker';

const KEYS = ['marketing_source', 'type'];
const fetchMock = vi.fn();
const calls = () => fetchMock.mock.calls.map(([url, init]) => ({ url, body: JSON.parse((init as RequestInit).body as string) }));
const visit = (path: string, search: string, opts: { host?: string; dashboardHost?: string; keys?: string[] } = {}) => {
  const host = opts.host ?? 'www.example.com';
  nav.path = path; nav.search = search;
  Object.defineProperty(window, 'location', { value: new URL(`https://${host}${path}${search ? '?' + search : ''}`), writable: true });
  return render(<LeadTracker keys={opts.keys ?? KEYS} dashboardHost={opts.dashboardHost} />);
};

beforeEach(() => { sessionStorage.clear(); fetchMock.mockReset(); fetchMock.mockResolvedValue(new Response(null, { status: 204 })); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('LeadTracker', () => {
  it('sends the tracked keys of a marketing link on the home page', () => {
    visit('/', 'marketing_source=insta&type=friend');
    expect(calls()).toEqual([{ url: '/api/leads', body: { path: '/', params: { marketing_source: 'insta', type: 'friend' } } }]);
  });
  it('sends only the tracked keys, not the rest of the query string', () => {
    visit('/workshops', 'marketing_source=insta&city=jaipur&fbclid=abc&type=friend');
    expect(calls()[0].body).toEqual({ path: '/workshops', params: { marketing_source: 'insta', type: 'friend' } });
  });
  it('sends a link that has just one of the tracked keys', () => {
    visit('/', 'type=friend&city=jaipur');
    expect(calls()[0].body.params).toEqual({ type: 'friend' });
  });
  it('follows the keys it is given: an admin-added key is sent, a removed one is not', () => {
    visit('/', 'campaign=diwali&marketing_source=insta', { keys: ['campaign'] });
    expect(calls()[0].body.params).toEqual({ campaign: 'diwali' });
  });
  it('sends repeated keys as a list and keeps encoded values', () => {
    visit('/', 'marketing_source=%22insta%22&type=a&type=b');
    expect(calls()[0].body.params).toEqual({ marketing_source: '"insta"', type: ['a', 'b'] });
  });
  it('sends nothing when none of the tracked keys is in the link', () => {
    visit('/workshops', 'city=jaipur&host=1');
    visit('/', '');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('sends nothing when the key list is empty', () => {
    visit('/', 'marketing_source=insta', { keys: [] });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each(['/trending', '/categories', '/categories/pottery', '/cities/jaipur', '/states/rajasthan', '/workshops/block-printing', '/products/blue-vase'])('sends the real path from %s', path => {
    visit(path, 'marketing_source=insta&type=friend');
    expect(calls()).toEqual([{ url: '/api/leads', body: { path, params: { marketing_source: 'insta', type: 'friend' } } }]);
  });
  it.each(['/about', '/contact', '/signin', '/dashboard', '/dashboard/leads', '/admin', '/fair', '/sell', '/artists/asha'])('sends nothing on %s', path => {
    visit(path, 'marketing_source=insta');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('moving to another tracked page with the link still in the URL sends again for that page', () => {
    visit('/products/a', 'marketing_source=insta');
    visit('/products/b', 'marketing_source=insta');
    expect(calls().map(c => c.body.path)).toEqual(['/products/a', '/products/b']);
  });
  it('sends nothing on the dashboard host, even at /', () => {
    visit('/', 'marketing_source=insta', { host: 'dashboard.example.com', dashboardHost: 'dashboard.example.com' });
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
  it('imports only the database-free lead-config, never lib/leads or lib/lead-settings (they pull postgres into the browser bundle)', async () => {
    const src = (await import('node:fs')).readFileSync('src/components/LeadTracker.tsx', 'utf8');
    expect(src).toMatch(/from '@\/lib\/lead-config'/);
    expect(src).not.toMatch(/from '@\/lib\/leads?(-settings)?'/);
  });
  it('the admin components stay browser-safe too', async () => {
    const fs = await import('node:fs');
    for (const f of ['src/components/LeadsAdmin.tsx', 'src/components/LeadKeysForm.tsx']) expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(/from '@\/lib\/(leads|lead-settings)'|from '@\/db/);
  });
});
