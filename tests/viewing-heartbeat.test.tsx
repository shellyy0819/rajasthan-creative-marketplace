// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
const sent = vi.hoisted(() => vi.fn());
vi.mock('@/lib/track', () => ({ sendViewing: sent }));
import { ViewingHeartbeat } from '@/components/ViewingHeartbeat';
import { HEARTBEAT_MS } from '@/lib/viewers-shared';

const setVisibility = (v: 'visible' | 'hidden') => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); };
beforeEach(() => { vi.useFakeTimers(); sent.mockReset(); setVisibility('visible'); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('ViewingHeartbeat', () => {
  it('beats at once and then every 15 seconds', () => {
    render(<ViewingHeartbeat productId="p1" />);
    expect(sent).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(HEARTBEAT_MS * 2);
    expect(sent).toHaveBeenCalledTimes(3);
    expect(sent).toHaveBeenCalledWith('p1');
  });
  it('stops while the tab is hidden and beats again as it comes back', () => {
    render(<ViewingHeartbeat productId="p1" />);
    setVisibility('hidden');
    vi.advanceTimersByTime(HEARTBEAT_MS * 4);
    expect(sent).toHaveBeenCalledTimes(1);
    setVisibility('visible');
    expect(sent).toHaveBeenCalledTimes(2);
  });
  it('does not beat when opened in a hidden tab, and stops when the page goes', () => {
    setVisibility('hidden');
    const { unmount } = render(<ViewingHeartbeat productId="p1" />);
    expect(sent).not.toHaveBeenCalled();
    setVisibility('visible');
    unmount();
    vi.advanceTimersByTime(HEARTBEAT_MS * 3);
    expect(sent).toHaveBeenCalledTimes(1);
  });
});
