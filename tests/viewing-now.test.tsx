// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { ViewingNow } from '@/components/ViewingNow';
import { VIEWERS_POLL_MS } from '@/lib/viewers-shared';

const fetchMock = vi.fn();
let counts: Record<string, number> = {};
const setVisibility = (v: 'visible' | 'hidden') => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); };
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
beforeEach(() => {
  vi.useFakeTimers(); setVisibility('visible'); counts = {};
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => new Response(JSON.stringify({ counts }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('ViewingNow', () => {
  it('shows nothing for a quiet product, and one request covers every card on the page', async () => {
    render(<><ViewingNow productId="p1" /><ViewingNow productId="p2" /></>);
    await tick(100);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/viewers?ids=p1,p2');
    expect(screen.queryByTestId('viewing-now')).toBeNull();
  });
  it('shows "N viewing now" only on the card the server names', async () => {
    counts = { p2: 8 };
    render(<><ViewingNow productId="p1" /><ViewingNow productId="p2" /></>);
    await tick(100);
    expect(screen.getAllByTestId('viewing-now')).toHaveLength(1);
    expect(screen.getByTestId('viewing-now').textContent).toBe('8 viewing now');
  });
  it('follows the count up and drops the pill when the crowd leaves', async () => {
    counts = { p1: 6 };
    render(<ViewingNow productId="p1" />);
    await tick(100);
    expect(screen.getByTestId('viewing-now').textContent).toBe('6 viewing now');
    counts = { p1: 9 };
    await tick(VIEWERS_POLL_MS);
    expect(screen.getByTestId('viewing-now').textContent).toBe('9 viewing now');
    counts = {};
    await tick(VIEWERS_POLL_MS);
    expect(screen.queryByTestId('viewing-now')).toBeNull();
  });
  it('does not ask while the tab is hidden, and asks again as it comes back', async () => {
    render(<ViewingNow productId="p1" />);
    await tick(100);
    setVisibility('hidden');
    await tick(VIEWERS_POLL_MS * 3);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    setVisibility('visible');
    await tick(10);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it('stops polling when the last card goes, and a failed request leaves the last numbers', async () => {
    counts = { p1: 6 };
    const { unmount } = render(<ViewingNow productId="p1" />);
    await tick(100);
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await tick(VIEWERS_POLL_MS);
    expect(screen.getByTestId('viewing-now').textContent).toBe('6 viewing now');
    unmount();
    const calls = fetchMock.mock.calls.length;
    await tick(VIEWERS_POLL_MS * 3);
    expect(fetchMock).toHaveBeenCalledTimes(calls);
  });
});
