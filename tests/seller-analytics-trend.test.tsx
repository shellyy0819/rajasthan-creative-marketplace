// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AnalyticsTrend } from '@/components/AnalyticsTrend';

afterEach(cleanup);

// Seven days ending 2026-12-23. The last day has 1 visitor, 1 contact click and 1 like; the one before has 2 of each; the one before that none.
const series = [
  { day: '2026-12-17', visitors: 0, contacts: 0, likes: 0 }, { day: '2026-12-18', visitors: 0, contacts: 0, likes: 0 }, { day: '2026-12-19', visitors: 0, contacts: 0, likes: 0 },
  { day: '2026-12-20', visitors: 0, contacts: 0, likes: 0 }, { day: '2026-12-21', visitors: 0, contacts: 0, likes: 0 },
  { day: '2026-12-22', visitors: 2, contacts: 2, likes: 2 }, { day: '2026-12-23', visitors: 1, contacts: 1, likes: 1 },
];
const mount = () => { const { container } = render(<AnalyticsTrend series={series} days={7} showChange={false} />); return container.querySelector('.an-plot') as HTMLElement; };
const lastDay = (plot: HTMLElement) => fireEvent.keyDown(plot, { key: 'ArrowLeft' }); // from no day, the left arrow lands on the last one
const prevDay = (plot: HTMLElement) => fireEvent.keyDown(plot, { key: 'ArrowLeft' });

describe('the trend tooltip wording', () => {
  it('says "1 visitor", "1 contact click" and "1 like" for one, and the plural for 0 and 2', () => {
    const plot = mount();
    const status = screen.getByRole('status');
    lastDay(plot);
    expect(status.textContent).toMatch(/^1 visitor, 23 Dec/);
    prevDay(plot);
    expect(status.textContent).toMatch(/^2 visitors, 22 Dec/);
    prevDay(plot);
    expect(status.textContent).toMatch(/^0 visitors, 21 Dec/);

    fireEvent.click(screen.getByRole('button', { name: 'Contacts' }));
    lastDay(plot);
    expect(status.textContent).toMatch(/^1 contact click, 23 Dec/);
    prevDay(plot);
    expect(status.textContent).toMatch(/^2 contact clicks, 22 Dec/);

    fireEvent.click(screen.getByRole('button', { name: 'Likes' }));
    lastDay(plot);
    expect(status.textContent).toMatch(/^1 like, 23 Dec/);
    prevDay(plot);
    expect(status.textContent).toMatch(/^2 likes, 22 Dec/);
  });
});

describe('the trend tooltip is announced to screen readers', () => {
  it('has one polite live region that is in the page before any day is hovered, empty, and filled as days are read', () => {
    const plot = mount();
    const regions = screen.getAllByRole('status');
    expect(regions).toHaveLength(1);
    const live = regions[0];
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(live.textContent).toBe('');
    lastDay(plot);
    expect(screen.getByRole('status')).toBe(live); // the same element, so the change is announced
    expect(live.textContent).toMatch(/1 visitor, 23 Dec/);
    fireEvent.keyDown(plot, { key: 'Escape' });
    expect(live.textContent).toBe('');
  });
  it('keeps the visible tooltip out of the accessibility tree so it is not read twice', () => {
    const plot = mount();
    lastDay(plot);
    const tip = plot.querySelector('.an-tip') as HTMLElement;
    expect(tip.textContent).toMatch(/1 visitor, 23 Dec/);
    expect(tip.getAttribute('aria-hidden')).toBe('true');
    expect(tip.getAttribute('role')).toBeNull();
  });
});
