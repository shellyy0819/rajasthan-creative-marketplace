// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
import { ChristmasPaintingsRefresh } from '@/components/ChristmasPaintingsRefresh';

const fetchMock = vi.fn();
beforeEach(() => { refresh.mockClear(); fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('ChristmasPaintingsRefresh (Settings page)', () => {
  it('posts to the admin route, refreshes the page and confirms', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ version: 4 }) });
    render(<ChristmasPaintingsRefresh />);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh paintings' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/admin/settings/christmas-paintings', { method: 'POST' }));
    expect(await screen.findByText('Christmas paintings refreshed.')).toBeTruthy();
    expect(refresh).toHaveBeenCalledTimes(1);
  });
  it('shows the server\'s message when it refuses, and does not claim success', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: 'Admins only.' }) });
    render(<ChristmasPaintingsRefresh />);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh paintings' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Admins only.');
    expect(screen.queryByText('Christmas paintings refreshed.')).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
  });
  it('says so when the network fails', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    render(<ChristmasPaintingsRefresh />);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh paintings' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Network error. Please try again.');
  });
});
