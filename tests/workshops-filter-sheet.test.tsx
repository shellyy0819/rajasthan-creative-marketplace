// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup, within } from '@testing-library/react';

vi.mock('next/link', () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));
vi.mock('@/components/ContactArtistButton', () => ({ ContactArtistButton: () => null }));
vi.mock('@/components/LikeButton', () => ({ LikeButton: () => null }));
vi.mock('@/components/ReserveButton', () => ({ ReserveButton: () => null }));

import { QueryClient, QueryClientProvider, notifyManager } from '@tanstack/react-query';
import { LiveCatalog } from '@/components/LiveCatalog';

const renderCat = (ui: React.ReactElement) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, refetchOnWindowFocus: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
};
const ws = (id: string, title: string) => ({ id, title, type: 'FREE', pricePaise: 0, city: 'Jodhpur', cityId: 1, citySlug: 'jodhpur', venue: 'V', date: '2099-11-22', time: '10:30', seats: 20, booked: 6, host: 'H', description: 'd', status: 'APPROVED', kind: 'workshop', mode: 'in_person', topicId: null, endsOn: null, platform: null, schedule: null, languages: [], level: null, experience: null, certifications: null, freeTrial: false, freeTrialDays: null, whatsapp: null, instagram: null, website: null, images: [], prices: [] });
const prod = (id: string) => ({ id, name: 'Pot', category: 'Pottery', city: 'Jaipur', cityId: 1, citySlug: 'jaipur', pricePaise: 10000, seller: 'S', description: 'd', stock: 3, status: 'APPROVED' });
const CITIES = [{ name: 'Jaipur', slug: 'jaipur' }, { name: 'Jodhpur', slug: 'jodhpur' }];
const TWO = [ws('w1', 'Block printing'), ws('w2', 'Blue pottery')];

let fetchMock: ReturnType<typeof vi.fn>;
const phone = (matches: boolean) => vi.stubGlobal('matchMedia', vi.fn(() => ({ matches, addEventListener: () => undefined, removeEventListener: () => undefined })));
const mount = () => renderCat(<LiveCatalog cities={CITIES} kind="workshops" initialItems={TWO as never} initialValues={{}} />);
const flush = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

beforeEach(() => {
  vi.useFakeTimers();
  notifyManager.setScheduler(cb => cb());
  fetchMock = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve(TWO) } as Response));
  vi.stubGlobal('fetch', fetchMock);
  window.history.replaceState(null, '', '/workshops');
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); document.body.style.overflow = ''; });

describe('the /workshops filter sheet (phones)', () => {
  it('opens from the Filters button as a labelled dialog with City, Price, Format and Status above their dropdowns', async () => {
    phone(true);
    mount();
    await flush();
    const open = screen.getByRole('button', { name: 'Filters' });
    expect(open.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(open);
    const dialog = screen.getByRole('dialog', { name: 'Filters' });
    expect(open.getAttribute('aria-expanded')).toBe('true');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    for (const [label, name] of [['City', 'Filter by city'], ['Price', 'Filter by price'], ['Format', 'Filter by format'], ['Status', 'Filter by status']]) {
      const sel = within(dialog).getByRole('combobox', { name });
      expect(sel.closest('label')?.textContent).toContain(label);
    }
    expect(document.activeElement).toBe(dialog);
  });
  it('has an Okay button that closes the sheet', async () => {
    phone(true);
    mount();
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    const done = screen.getByRole('button', { name: 'Okay' });
    fireEvent.click(done);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('closes on Escape and on the backdrop, and gives focus back to the Filters button', async () => {
    phone(true);
    mount();
    await flush();
    const open = screen.getByRole('button', { name: 'Filters' });
    open.focus();
    fireEvent.click(open);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(open);
    fireEvent.click(open);
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(document.querySelector('.filter-sheet-backdrop')!);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('keeps Tab inside the sheet and stops the page behind it from scrolling while it is open', async () => {
    phone(true);
    mount();
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    expect(document.body.style.overflow).toBe('hidden');
    const done = screen.getByRole('button', { name: 'Okay' });
    done.focus();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Clear filters' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.body.style.overflow).toBe('');
  });
  it('counts the dropdowns in use on the Filters button (not the search), and Clear filters resets them but keeps the search', async () => {
    phone(true);
    mount();
    await flush();
    fireEvent.change(screen.getByLabelText('Search workshops'), { target: { value: 'yoga' } });
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Filter by format' }), { target: { value: 'online' } });
    await flush(400);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Filters, 1 in use' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Filters, 1 in use' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await flush(400);
    expect((screen.getByRole('combobox', { name: 'Filter by format' }) as HTMLSelectElement).value).toBe('');
    expect((screen.getByLabelText('Search workshops') as HTMLInputElement).value).toBe('yoga');
  });
  it('cannot open on a laptop, where the dropdowns stay in the row', async () => {
    phone(false);
    mount();
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('the shop keeps its own filter row', () => {
  it('has no Filters button, sheet or labels', async () => {
    phone(true);
    renderCat(<LiveCatalog cities={CITIES} kind="products" initialItems={[prod('p1')] as never} initialValues={{}} />);
    await flush();
    expect(screen.queryByRole('button', { name: /^Filters/ })).toBeNull();
    expect(document.querySelector('.filter-sheet')).toBeNull();
    expect(document.querySelector('.fsel')).toBeNull();
  });
});
