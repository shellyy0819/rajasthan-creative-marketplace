// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
const sent = vi.hoisted(() => vi.fn());
vi.mock('@/lib/track', () => ({ sendDwell: sent }));
import { DwellTracker } from '@/components/DwellTracker';

const setVisibility = (v: 'visible' | 'hidden') => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); };
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-08T10:00:00Z')); sent.mockReset(); setVisibility('visible'); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('DwellTracker', () => {
  it('reports the visible seconds when the tab is hidden', () => {
    render(<DwellTracker productId="p1" />);
    vi.advanceTimersByTime(12_400);
    setVisibility('hidden');
    expect(sent).toHaveBeenCalledExactlyOnceWith('p1', 12);
  });
  it('does not count hidden time, and a return starts a new stretch', () => {
    render(<DwellTracker productId="p1" />);
    vi.advanceTimersByTime(5_000);
    setVisibility('hidden');
    vi.advanceTimersByTime(60_000);
    setVisibility('visible');
    vi.advanceTimersByTime(7_000);
    window.dispatchEvent(new Event('pagehide'));
    expect(sent.mock.calls).toEqual([['p1', 5], ['p1', 7]]);
  });
  it('reports on unmount (client-side navigation) and never twice for the same seconds', () => {
    const { unmount } = render(<DwellTracker productId="p1" />);
    vi.advanceTimersByTime(3_000);
    window.dispatchEvent(new Event('pagehide'));
    unmount();
    expect(sent.mock.calls).toEqual([['p1', 3]]);
  });
  it('says nothing for a visit under a second', () => {
    const { unmount } = render(<DwellTracker productId="p1" />);
    vi.advanceTimersByTime(400);
    unmount();
    expect(sent).not.toHaveBeenCalled();
  });
  it('starts hidden: nothing is counted until the tab shows', () => {
    setVisibility('hidden');
    render(<DwellTracker productId="p1" />);
    vi.advanceTimersByTime(30_000);
    setVisibility('visible');
    vi.advanceTimersByTime(2_000);
    setVisibility('hidden');
    expect(sent.mock.calls).toEqual([['p1', 2]]);
  });
});
