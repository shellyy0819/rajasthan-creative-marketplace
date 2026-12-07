// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }), usePathname: () => '/dashboard/repeat-requests' }));
vi.mock('next/link', () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));
import { AdminTabs } from '@/components/AdminTabs';
import { RepeatRequestsAdmin } from '@/components/RepeatRequestsAdmin';
import { RepeatRequestsHost } from '@/components/RepeatRequestsHost';
import { RequestsOverview } from '@/components/RequestsOverview';
import type { AdminRepeatRequest, RepeatRequest } from '@/lib/repeat-requests-shared';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock); refresh.mockClear(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const row = (i: number, over: Partial<AdminRepeatRequest> = {}): AdminRepeatRequest => ({
  id: `r${i}`, createdAt: `2026-12-0${(i % 9) + 1}T10:00:00.000Z`, workshopId: i % 2 ? 'w1' : 'w2', workshopTitle: i % 2 ? 'Lac Craft' : 'Block Printing', kind: i % 2 ? 'again' : 'next',
  name: `Visitor ${i}`, email: `v${i}@example.com`, message: i === 1 ? 'Weekends work best.' : null, mailState: 'sent', closedAt: null, phone: null, ...over,
});
const PHONE = '9876543210';

describe('the admin tab list', () => {
  it('has Repeat requests right after Workshop requests', () => {
    render(<AdminTabs />);
    const labels = screen.getAllByRole('link').map(a => a.textContent);
    expect(labels.indexOf('Repeat requests')).toBe(labels.indexOf('Workshop requests') + 1);
    expect(screen.getByRole('link', { name: 'Repeat requests' }).getAttribute('href')).toBe('/dashboard/repeat-requests');
  });
});

describe('RepeatRequestsAdmin', () => {
  const rows = [row(1, { phone: PHONE }), row(2, { mailState: 'not_sent' }), row(3, { mailState: 'sent_to_team' }), row(4, { closedAt: '2026-12-05T00:00:00.000Z', mailState: 'not_sent' })];
  const draw = () => render(<RepeatRequestsAdmin rows={rows} hostEmails={{ w1: 'host@lac.in', w2: null }} />);

  it('shows the phone for a row that has one, and the choice and message', () => {
    draw();
    const all = screen.getByRole('table', { name: /all requests/i });
    expect(within(all).getByText(/9876543210/)).toBeTruthy();
    expect(within(all).getAllByText('Run it again').length).toBeGreaterThan(0);
    expect(within(all).getByText('Weekends work best.')).toBeTruthy();
    expect(within(all).getByRole('link', { name: 'v1@example.com' }).getAttribute('href')).toBe('mailto:v1@example.com');
  });
  it('labels each row by how its host email went', () => {
    draw();
    const all = screen.getByRole('table', { name: /all requests/i });
    for (const label of ['Sent to host', 'Email not sent', 'Sent to team only', 'Closed']) expect(within(all).getAllByText(label).length).toBeGreaterThan(0);
  });
  it('offers Pass on to host only on open rows the host did not get, and Mark closed / Reopen', () => {
    draw();
    expect(screen.getAllByRole('button', { name: 'Pass on to host' })).toHaveLength(2); // r2 not_sent, r3 sent_to_team; r4 is closed, r1 was sent
    expect(screen.getAllByRole('button', { name: 'Mark closed' })).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: 'Reopen' })).toHaveLength(1);
  });
  it('shows each workshop host in the by-workshop table and explains the pills', () => {
    render(<RepeatRequestsAdmin rows={rows} hostEmails={{}} hosts={{ w1: 'Marwar Lac', w2: 'Rang Studio' }} />);
    const by = screen.getByRole('table', { name: /by workshop/i });
    expect(within(by).getByRole('columnheader', { name: 'Host' })).toBeTruthy();
    expect(within(by).getByText('Marwar Lac')).toBeTruthy();
    expect(screen.getByText(/did not get the email/i)).toBeTruthy();
  });
  it('summarises by workshop and filters the list on View requests', () => {
    draw();
    const by = screen.getByRole('table', { name: /by workshop/i });
    expect(within(by).getByText('Lac Craft')).toBeTruthy();
    fireEvent.click(within(by).getAllByRole('button', { name: 'View requests' })[0]);
    const all = screen.getByRole('table', { name: /all requests/i });
    const titles = within(all).getAllByRole('row').slice(1).map(r => r.textContent);
    expect(titles.length).toBeGreaterThan(0);
    expect(new Set(titles.map(t => /Lac Craft|Block Printing/.exec(t ?? '')?.[0])).size).toBe(1);
  });
  it('Pass on to host opens a draft to the known host address, with no phone in it', () => {
    render(<RepeatRequestsAdmin rows={[row(3, { mailState: 'sent_to_team', phone: PHONE })]} hostEmails={{ w1: 'host@lac.in' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pass on to host' }));
    const d = document.querySelector('dialog')!;
    expect(within(d).getByRole('heading', { name: 'Pass on to the host' })).toBeTruthy();
    expect((within(d).getByLabelText(/^to/i) as HTMLInputElement).value).toBe('host@lac.in');
    expect((within(d).getByLabelText(/^to/i) as HTMLInputElement).readOnly).toBe(true);
    expect((within(d).getByLabelText(/message/i) as HTMLTextAreaElement).value).not.toContain(PHONE);
    expect(d.innerHTML).not.toContain(PHONE);
  });
  it('lets the admin type an address when no host address is known', () => {
    render(<RepeatRequestsAdmin rows={[row(2, { mailState: 'not_sent' })]} hostEmails={{ w2: null }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pass on to host' }));
    const to = within(document.querySelector('dialog')!).getByLabelText(/^to/i) as HTMLInputElement;
    expect(to.value).toBe('');
    expect(to.readOnly).toBe(false);
  });
  it('Mark closed sends the change and refreshes; a refusal shows an error and keeps the row', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) });
    render(<RepeatRequestsAdmin rows={[row(1)]} hostEmails={{}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mark closed' }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith('/api/repeat-requests/r1', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ closed: true }) }));
    cleanup();
    fetchMock.mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ error: 'Forbidden' }) });
    render(<RepeatRequestsAdmin rows={[row(1)]} hostEmails={{}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mark closed' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Forbidden/);
  });
  it('shows the latest 50 and a Show more button', () => {
    const many = Array.from({ length: 60 }, (_, i) => row(i + 1));
    render(<RepeatRequestsAdmin rows={many} hostEmails={{}} />);
    const all = () => screen.getByRole('table', { name: /all requests/i });
    expect(within(all()).getAllByRole('row')).toHaveLength(51);
    fireEvent.click(screen.getByRole('button', { name: /show more/i }));
    expect(within(all()).getAllByRole('row')).toHaveLength(61);
  });
  it('says so when there are none', () => {
    render(<RepeatRequestsAdmin rows={[]} hostEmails={{}} />);
    expect(screen.getByText(/No repeat requests yet/)).toBeTruthy();
  });
});

describe('RequestsOverview: repeat requests', () => {
  const none = { cities: [], listings: [], workshops: [] };
  it('shows no notice and no block when the prop is left out (the other blocks are unchanged)', () => {
    render(<RequestsOverview {...none} />);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('heading', { name: /Repeat requests/ })).toBeNull();
  });
  it('shows a notice with the counts when requests did not reach their host, and links to the tab', () => {
    render(<RequestsOverview {...none} repeats={[row(1, { phone: PHONE }), row(2, { mailState: 'not_sent' }), row(3, { mailState: 'not_sent' }), row(5, { mailState: 'sent_to_team' }), row(7, { mailState: 'not_sent', closedAt: '2026-12-05T00:00:00.000Z' })]} />);
    const n = screen.getByRole('status');
    expect(n.textContent).toContain('3 repeat requests did not reach their host.');
    expect(n.textContent).toContain('Email not sent: 2');
    expect(n.textContent).toContain('Sent to team only: 1');
    expect(within(n).getByRole('link', { name: /Open Repeat requests to pass them on/ }).getAttribute('href')).toBe('/dashboard/repeat-requests');
  });
  it('shows no notice when every request reached its host', () => {
    render(<RequestsOverview {...none} repeats={[row(1)]} />);
    expect(screen.queryByRole('status')).toBeNull();
  });
  it('lists each request as "workshop · name asked …" with a pill, and never shows a phone number', () => {
    const { container } = render(<RequestsOverview {...none} repeats={[row(1, { phone: PHONE }), row(2)]} />);
    const b = screen.getByRole('heading', { name: /Repeat requests/ }).closest('section')!;
    const items = within(b).getAllByRole('listitem').map(li => li.textContent);
    expect(items[0]).toMatch(/Lac Craft.*Visitor 1 asked to run it again/);
    expect(items[1]).toMatch(/Block Printing.*Visitor 2 asked for the next date/);
    expect(container.innerHTML).not.toContain(PHONE);
  });
  it('points to the tab when there are more than the preview shows', () => {
    render(<RequestsOverview {...none} repeats={Array.from({ length: 20 }, (_, i) => row(i + 1))} />);
    expect(screen.getByText(/and 5 more: open the Repeat requests tab/)).toBeTruthy();
  });
});

describe('RepeatRequestsHost', () => {
  const hostRows: RepeatRequest[] = [1, 2].map(i => { const { phone: _p, ...r } = row(i, { phone: PHONE }); return r; });
  it('lists the requests with a Reply by email button each, and no phone', () => {
    const { container } = render(<RepeatRequestsHost rows={hostRows} workshopTitle="Lac Craft" />);
    expect(screen.getByRole('heading', { name: /Asked for another run/ })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Reply by email' })).toHaveLength(2);
    expect(container.innerHTML).not.toContain(PHONE);
    expect(screen.getByRole('link', { name: 'v1@example.com' }).getAttribute('href')).toBe('mailto:v1@example.com');
  });
  it('Reply by email opens a draft to the visitor, read-only, starting on the text that fits what they asked', () => {
    render(<RepeatRequestsHost rows={hostRows} workshopTitle="Lac Craft" />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Reply by email' })[0]); // r1 asked to run it again
    const d = document.querySelector('dialog')!;
    expect(within(d).getByRole('heading', { name: 'Reply to Visitor 1' })).toBeTruthy();
    expect((within(d).getByLabelText(/^to/i) as HTMLInputElement).value).toBe('v1@example.com');
    expect((within(d).getByLabelText(/^to/i) as HTMLInputElement).readOnly).toBe(true);
    expect((within(d).getByLabelText(/subject/i) as HTMLInputElement).value).toBe('Re: Lac Craft');
    expect((within(d).getByLabelText(/message/i) as HTMLTextAreaElement).value).toContain('[date] at [place]');
  });
});
