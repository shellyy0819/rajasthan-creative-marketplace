// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
import { ChristmasFindsForm } from '@/components/ChristmasFindsForm';

const pick = (n: number, category = 'Painting') => ({ id: `p${n}`, name: `Item ${n}`, category, pricePaise: n * 10000 });
const fetchMock = vi.fn();
beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }); refresh.mockClear(); fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const chosen = () => within(screen.getByRole('list', { name: 'Chosen products' })).queryAllByRole('listitem').map(li => li.textContent ?? '');
const type = async (text: string) => { fireEvent.change(screen.getByLabelText('Find a product'), { target: { value: text } }); await act(async () => { await vi.advanceTimersByTimeAsync(300); }); };
const searchUrls = () => fetchMock.mock.calls.map(c => new URL(String(c[0]), 'http://x'));

describe('ChristmasFindsForm (Settings page)', () => {
  it('shows the heading, the search box, the category choices and the chosen list in order', () => {
    render(<ChristmasFindsForm initial={[pick(3), pick(1)]} categories={['Painting', 'Crochet']} />);
    expect(screen.getByRole('heading', { name: 'Christmas Finds' })).toBeTruthy();
    expect(screen.getByLabelText('Find a product')).toBeTruthy();
    const options = [...(screen.getByLabelText('Category') as HTMLSelectElement).options].map(o => o.text);
    expect(options).toEqual(['All categories', 'Painting', 'Crochet']);
    expect(chosen()[0]).toContain('Item 3');
    expect(chosen()[1]).toContain('Item 1');
  });

  it('searches the public products by title (after a pause) and by category, and lists what it finds with an Add button', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => [pick(7), pick(8)] });
    render(<ChristmasFindsForm initial={[]} categories={['Painting']} />);
    await type('lamp');
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const u = searchUrls()[0];
    expect([u.pathname, u.searchParams.get('q'), u.searchParams.get('limit'), u.searchParams.has('category')]).toEqual(['/api/products', 'lamp', '20', false]);
    expect(await screen.findByRole('button', { name: 'Add Item 7' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'Painting' } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(searchUrls()[1].searchParams.get('category')).toBe('Painting');
  });

  it('adds a result to the end of the chosen list and disables its Add; moves and removes keep the order', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => [pick(7), pick(8)] });
    render(<ChristmasFindsForm initial={[pick(1)]} categories={[]} />);
    await type('x');
    fireEvent.click(await screen.findByRole('button', { name: 'Add Item 7' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add Item 8' }));
    expect(chosen().map(t => t.match(/Item \d/)![0])).toEqual(['Item 1', 'Item 7', 'Item 8']);
    expect((screen.getByRole('button', { name: 'Add Item 7' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Move Item 8 up' }));
    expect(chosen().map(t => t.match(/Item \d/)![0])).toEqual(['Item 1', 'Item 8', 'Item 7']);
    expect((screen.getByRole('button', { name: 'Move Item 1 up' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Move Item 7 down' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Item 8' }));
    expect(chosen().map(t => t.match(/Item \d/)![0])).toEqual(['Item 1', 'Item 7']);
  });

  it('stops at 24: every Add is disabled and a note says so', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => [pick(99)] });
    render(<ChristmasFindsForm initial={Array.from({ length: 24 }, (_, i) => pick(i + 1))} categories={[]} />);
    await type('x');
    expect((await screen.findByRole('button', { name: 'Add Item 99' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('You can pick up to 24.')).toBeTruthy();
  });

  it('saves the ids in the shown order, refreshes the page and confirms', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ products: [pick(2), pick(1)], max: 24 }) });
    render(<ChristmasFindsForm initial={[pick(1), pick(2)]} categories={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Move Item 2 up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/admin/settings/christmas-finds', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ ids: ['p2', 'p1'] }) })));
    expect(await screen.findByText('Christmas Finds saved.')).toBeTruthy();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('shows the server\'s message when it refuses and does not refresh', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: 'Not a published product: p1.' }) });
    render(<ChristmasFindsForm initial={[pick(1)]} categories={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Not a published product: p1.');
    expect(refresh).not.toHaveBeenCalled();
  });
});
