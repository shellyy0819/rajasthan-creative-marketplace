// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }), usePathname: () => '/dashboard/leads' }));
vi.mock('next/link', () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));
import { AdminTabs } from '@/components/AdminTabs';
import { LeadKeysForm } from '@/components/LeadKeysForm';
import { LeadsAdmin } from '@/components/LeadsAdmin';
import type { AdminLead } from '@/lib/lead-config';

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock); refresh.mockClear(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const ok = (keys: string[]) => new Response(JSON.stringify({ keys }), { status: 200, headers: { 'content-type': 'application/json' } });

describe('the admin tab list', () => {
  it('has a Leads tab linking to /dashboard/leads, marked current there', () => {
    render(<AdminTabs />);
    const tab = screen.getByRole('link', { name: 'Leads' });
    expect(tab.getAttribute('href')).toBe('/dashboard/leads');
    expect(tab.getAttribute('aria-current')).toBe('page');
  });
});

describe('LeadKeysForm', () => {
  const list = () => screen.getByRole('list', { name: 'Tracked keys' });
  const keysShown = () => within(list()).queryAllByRole('listitem').map(li => li.textContent?.replace(/\s*✕$/, '').trim());

  it('shows the saved keys, with Save off until something changes', () => {
    render(<LeadKeysForm initial={['marketing_source', 'type']} />);
    expect(keysShown()).toEqual(['marketing_source', 'type']);
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
  });
  it('adds a key with the Add button or Enter, and removes one with its ✕', () => {
    render(<LeadKeysForm initial={['marketing_source', 'type']} />);
    const input = screen.getByLabelText(/Add a key/);
    fireEvent.change(input, { target: { value: 'campaign' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    fireEvent.change(input, { target: { value: 'ref' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(keysShown()).toEqual(['marketing_source', 'type', 'campaign', 'ref']);
    expect((input as HTMLInputElement).value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Remove type' }));
    expect(keysShown()).toEqual(['marketing_source', 'campaign', 'ref']);
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(false);
  });
  it('explains a key it will not take: blank, spaces, repeat', () => {
    render(<LeadKeysForm initial={['type']} />);
    const input = screen.getByLabelText(/Add a key/);
    fireEvent.change(input, { target: { value: 'my key' } }); fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByRole('alert').textContent).toMatch(/not a valid key/);
    fireEvent.change(input, { target: { value: 'type' } }); fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByRole('alert').textContent).toMatch(/already tracked/);
    fireEvent.change(input, { target: { value: '  ' } }); fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByRole('alert').textContent).toMatch(/Type a key first/);
    expect(keysShown()).toEqual(['type']);
  });
  it('saves the list to the API, includes a key typed but not yet added, refreshes and confirms', async () => {
    fetchMock.mockResolvedValue(ok(['marketing_source', 'campaign']));
    render(<LeadKeysForm initial={['marketing_source', 'type']} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove type' }));
    fireEvent.change(screen.getByLabelText(/Add a key/), { target: { value: 'campaign' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/admin/settings/leads');
    expect((init as RequestInit).method).toBe('PUT');
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({ keys: ['marketing_source', 'campaign'] });
    expect(screen.getByRole('status').textContent).toMatch(/saved/i);
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
  });
  it('shows the server’s reason when saving fails and keeps the edits', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: 'Add at least one key to track.' }), { status: 400, headers: { 'content-type': 'application/json' } }));
    render(<LeadKeysForm initial={['type']} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove type' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/at least one key/i));
    expect(refresh).not.toHaveBeenCalled();
    expect(keysShown()).toEqual([]);
  });
  it('a network failure is reported, not thrown', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    render(<LeadKeysForm initial={['type']} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove type' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/network/i));
  });
});

describe('LeadsAdmin', () => {
  const lead = (i: number, params: AdminLead['params'], path = '/'): AdminLead => ({ id: `l${i}`, createdAt: `2026-12-0${(i % 9) + 1}T10:00:00.000Z`, path, params });
  const counts = { marketing_source: [{ value: 'insta', count: 2 }, { value: 'facebook', count: 1 }], type: [{ value: 'friend', count: 2 }] };

  it('says so when there are no leads', () => {
    render(<LeadsAdmin rows={[]} total={0} keys={['marketing_source', 'type']} counts={{}} />);
    expect(screen.getByText(/No leads yet/)).toBeTruthy();
  });
  it('lists leads with the page and one column per tracked key, and — for a missing value', () => {
    render(<LeadsAdmin rows={[lead(1, { marketing_source: 'insta', type: 'friend' }), lead(2, { marketing_source: 'facebook' }, '/products/blue-vase')]} total={2} keys={['marketing_source', 'type']} counts={counts} />);
    const table = screen.getByRole('table', { name: 'All leads' });
    expect(within(table).getAllByRole('columnheader').map(h => h.textContent)).toEqual(['Received', 'Page', 'marketing_source', 'type']);
    const rows = within(table).getAllByRole('row').slice(1);
    expect(within(rows[0]).getAllByRole('cell').slice(1).map(c => c.textContent)).toEqual(['/', 'insta', 'friend']);
    expect(within(rows[1]).getAllByRole('cell').slice(1).map(c => c.textContent)).toEqual(['/products/blue-vase', 'facebook', '—']);
  });
  it('keeps the data of a key that is no longer tracked as an extra column, and shows a list value on one line', () => {
    render(<LeadsAdmin rows={[lead(1, { marketing_source: 'insta', campaign: 'diwali', type: ['a', 'b'] })]} total={1} keys={['marketing_source', 'type']} counts={counts} />);
    const table = screen.getByRole('table', { name: 'All leads' });
    expect(within(table).getAllByRole('columnheader').map(h => h.textContent)).toEqual(['Received', 'Page', 'marketing_source', 'type', 'campaign']);
    expect(within(table).getAllByRole('cell').map(c => c.textContent).slice(2)).toEqual(['insta', 'a, b', 'diwali']);
  });
  it('shows the count per value of the chosen key and switches key', () => {
    render(<LeadsAdmin rows={[lead(1, { marketing_source: 'insta' })]} total={3} keys={['marketing_source', 'type']} counts={counts} />);
    let t = screen.getByRole('table', { name: 'Leads by marketing_source' });
    expect(within(t).getAllByRole('row').slice(1).map(r => r.textContent)).toEqual(['insta2', 'facebook1']);
    fireEvent.change(screen.getByLabelText('Group leads by key'), { target: { value: 'type' } });
    t = screen.getByRole('table', { name: 'Leads by type' });
    expect(within(t).getAllByRole('row').slice(1).map(r => r.textContent)).toEqual(['friend2']);
  });
  it('shows 50 at a time, and says when the list is the newest part of a bigger total', () => {
    const rows = Array.from({ length: 120 }, (_, i) => lead(i, { marketing_source: `s${i}` }));
    render(<LeadsAdmin rows={rows} total={900} keys={['marketing_source']} counts={{ marketing_source: [] }} />);
    expect(screen.getByText(/The newest 120 of 900 leads/)).toBeTruthy();
    expect(within(screen.getByRole('table', { name: 'All leads' })).getAllByRole('row')).toHaveLength(51);
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(within(screen.getByRole('table', { name: 'All leads' })).getAllByRole('row')).toHaveLength(101);
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });
});
