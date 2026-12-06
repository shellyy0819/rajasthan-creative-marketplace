// @vitest-environment jsdom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

import { WorkshopDesignAdmin } from '@/components/WorkshopDesignAdmin';

const fetchMock = vi.fn();
const ok = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });
const markup = (live: 'current' | 'taped', previewing: boolean) => renderToStaticMarkup(<WorkshopDesignAdmin live={live} previewing={previewing} />);

beforeEach(() => { fetchMock.mockReset(); router.push.mockReset(); router.refresh.mockReset(); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Workshop page design panel: what shows', () => {
  it('current design live, not previewing: status, Preview and Publish; no Switch back', () => {
    const html = markup('current', false);
    expect(html).toContain('Workshop page design');
    expect(html).toContain('Live for everyone: Current design');
    expect(html).toContain('Preview new design');
    expect(html).toContain('Publish new design');
    expect(html).not.toContain('Switch back');
    expect(html).not.toContain('Previewing: on');
    expect(html).not.toContain('<dialog');
  });
  it('previewing: Previewing: on and Stop preview replace Preview new design', () => {
    const html = markup('current', true);
    expect(html).toContain('Previewing: on');
    expect(html).toContain('Stop preview');
    expect(html).not.toContain('Preview new design');
    expect(html).toContain('Publish new design');
  });
  it('new design live: status and Switch back only', () => {
    const html = markup('taped', false);
    expect(html).toContain('Live for everyone: New design');
    expect(html).toContain('Switch back to current design');
    expect(html).not.toContain('Publish new design');
    expect(html).not.toContain('Preview new design');
  });
  it('buttons sit in .admin-row-actions and all are real buttons of type button', () => {
    const html = markup('current', false);
    expect(html).toContain('admin-row-actions');
    expect(html).not.toMatch(/<button(?![^>]*type="button")/);
  });
});

describe('Workshop page design panel: actions', () => {
  it('Publish asks first, then PUTs the design, refreshes and shows the success toast', async () => {
    fetchMock.mockResolvedValue(ok({ design: 'taped' }));
    render(<WorkshopDesignAdmin live="current" previewing={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Publish new design' }));
    const dlg = screen.getByRole('dialog');
    expect(within(dlg).getByText('Every workshop, meetup, pop-up, market and online class page will switch to the new design for all visitors.')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(within(dlg).getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/settings/workshop-design', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ design: 'taped' }) }));
    expect(screen.getByRole('status').textContent).toContain('Published. Visitors see the new design within a few seconds.');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Live for everyone: New design')).toBeTruthy();
  });
  it('Cancel and Escape close the confirm without any request', () => {
    render(<WorkshopDesignAdmin live="current" previewing={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Publish new design' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Publish new design' }));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('Switch back asks first, then PUTs current', async () => {
    fetchMock.mockResolvedValue(ok({ design: 'current' }));
    render(<WorkshopDesignAdmin live="taped" previewing={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Switch back to current design' }));
    const dlg = screen.getByRole('dialog');
    expect(within(dlg).getByText('Every workshop, meetup, pop-up, market and online class page will go back to the current design for all visitors.')).toBeTruthy();
    fireEvent.click(within(dlg).getByRole('button', { name: 'Switch back' }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/settings/workshop-design', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ design: 'current' }) }));
    expect(screen.getByRole('status').textContent).toContain('Switched back to the current design.');
    expect(screen.getByText('Live for everyone: Current design')).toBeTruthy();
  });
  it('the confirm button is disabled and aria-busy while the request is pending, and only one request is sent', async () => {
    let done: (v: unknown) => void = () => {};
    fetchMock.mockReturnValue(new Promise(r => { done = r; }));
    render(<WorkshopDesignAdmin live="current" previewing={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Publish new design' }));
    const confirm = within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish' });
    fireEvent.click(confirm);
    await waitFor(() => expect(confirm.getAttribute('aria-busy')).toBe('true'));
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish' }).textContent).toBe('Publish');
    fireEvent.click(confirm);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    done(ok({ design: 'taped' }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });
  it('an error response shows the API message in an error toast, keeps the live design and re-enables the buttons', async () => {
    fetchMock.mockResolvedValue(ok({ error: 'Admins only.' }, 403));
    render(<WorkshopDesignAdmin live="current" previewing={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Publish new design' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Admins only.');
    expect(router.refresh).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Live for everyone: Current design')).toBeTruthy();
    for (const name of ['Preview new design', 'Publish new design']) {
      const b = screen.getByRole('button', { name }) as HTMLButtonElement;
      expect(b.disabled).toBe(false);
      expect(b.getAttribute('aria-busy')).toBe('false');
    }
  });
  it('a network failure shows a generic error toast', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    render(<WorkshopDesignAdmin live="taped" previewing={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Switch back to current design' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Switch back' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Network error. Please try again.');
  });
  it('Preview new design POSTs the preview cookie, then opens /workshops in the same tab', async () => {
    fetchMock.mockResolvedValue(ok({ ok: true }));
    render(<WorkshopDesignAdmin live="current" previewing={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Preview new design' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/workshops'));
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/workshop-design/preview', expect.objectContaining({ method: 'POST' }));
  });
  it('Preview failing shows the error toast and does not navigate', async () => {
    fetchMock.mockResolvedValue(ok({ error: 'Admins only.' }, 403));
    render(<WorkshopDesignAdmin live="current" previewing={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Preview new design' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Admins only.');
    expect(router.push).not.toHaveBeenCalled();
  });
  it('Stop preview DELETEs the cookie and refreshes', async () => {
    fetchMock.mockResolvedValue(ok({ ok: true }));
    render(<WorkshopDesignAdmin live="current" previewing />);
    fireEvent.click(screen.getByRole('button', { name: 'Stop preview' }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/workshop-design/preview', expect.objectContaining({ method: 'DELETE' }));
    expect(router.push).not.toHaveBeenCalled();
  });
});
