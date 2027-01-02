import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { periodStatuses } from '@/lib/analytics-coverage';
import type { AnalyticsReport, ListingStat, Totals } from '@/lib/seller-analytics';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: () => {} }),
  usePathname: () => '/dashboard/analysis',
  useSearchParams: () => new URLSearchParams('seller=abc'),
}));
import { SellerAnalytics } from '@/components/SellerAnalytics';
import { AnalyticsPeriodSelect } from '@/components/AnalyticsPeriodSelect';
import { niceAxis } from '@/components/AnalyticsTrend';
import { fmtInt } from '@/lib/analytics-format';

const TODAY = '2026-12-23';
const totals = (visitors: number, contacts: number, likes: number): Totals => ({ visitors, contacts, likes, contactRate: visitors > 0 ? contacts / visitors : 0 });
const product = (o: Partial<ListingStat> = {}): ListingStat => ({ id: 'p1', kind: 'product', name: 'Blue pottery vase', visitors: 40, visitorsPrev: 20, contacts: 6, likes: 3, avgSeconds: 42, ...o });
const workshop = (o: Partial<ListingStat> = {}): ListingStat => ({ id: 'w1', kind: 'workshop', name: 'Block printing class', visitors: 30, visitorsPrev: 30, contacts: 4, likes: null, avgSeconds: null, ...o });
const days = (n: number) => Array.from({ length: n }, (_, i) => ({ day: new Date(Date.parse(`${TODAY}T00:00:00Z`) - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10), visitors: i % 5, contacts: i % 3, likes: i % 4 === 0 ? 1 : 0 }));

/** A weekly report with two periods of history: both totals, the change, a best product, channels and two listings. */
const report = (o: Partial<AnalyticsReport> = {}): AnalyticsReport => ({
  sellerId: 's1', today: TODAY, coverageStart: '2026-01-01', ageDays: 356,
  periods: periodStatuses('2026-01-01', TODAY), period: 'week',
  current: totals(120, 18, 9), previous: totals(100, 20, 3),
  series: days(14),
  channels: [{ method: 'whatsapp', clicks: 10 }, { method: 'call', clicks: 6 }, { method: 'copy', clicks: 2 }],
  best: { ...product(), windowDays: 7 },
  listings: [product(), workshop()],
  ...o,
});
const view = (r: AnalyticsReport, preview = false) => renderToStaticMarkup(<SellerAnalytics data={r} preview={preview} />);
const text = (h: string) => h.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const kpi = (h: string, label: string) => new RegExp(`<div class="an-kpi"[^>]*>(?:(?!an-kpi").)*?${label}(?:(?!an-kpi").)*`, 's').exec(h)?.[0] ?? '';

describe('C6 the four figures and their changes', () => {
  it('shows the four figures and each change with its sign, up in the green class and down in the danger class', () => {
    const h = view(report());
    for (const label of ['Visitors', 'Contact clicks', 'Contact rate', 'Likes']) expect(h).toContain(label);
    // visitors 120 vs 100: +20%, contacts 18 vs 20: -10%, likes 9 vs 3: +200%
    expect(kpi(h, 'Visitors')).toMatch(/an-up[^>]*>\+20%/);
    expect(kpi(h, 'Contact clicks')).toMatch(/an-down[^>]*>−10%/);
    expect(kpi(h, 'Likes')).toMatch(/an-up[^>]*>\+200%/);
    // rate 15% vs 20%: shown as a percentage, its change in points
    expect(kpi(h, 'Contact rate')).toContain('15%');
    expect(kpi(h, 'Contact rate')).toMatch(/an-down[^>]*>−5 pt/);
    expect(h).toContain('vs the 7 days before');
    expect(text(h)).toContain('120');
  });
});

describe('C7 not enough history for a comparison', () => {
  it('when showChange is false it shows the totals and "Comparison from <date>" instead of a percentage', () => {
    const periods = periodStatuses('2026-12-10', TODAY); // age 13: weekly offered, no change until 2026-12-24
    const r = report({ periods, previous: null, series: days(7), coverageStart: '2026-12-10', ageDays: 13, listings: [{ ...product(), visitorsPrev: null }] });
    const h = view(r);
    expect(text(h)).toContain('Comparison from 24 Dec 2026');
    expect(h).not.toMatch(/an-up|an-down/);
    expect(h).not.toMatch(/>[+−]\d/); // no signed change anywhere in the figures
    expect(text(h)).toContain('120');
    expect(h).not.toContain('Change</th>');
  });
});

describe('C8 only offered periods; none offered', () => {
  it('the Compare select lists only the offered periods and is absent when none is offered', () => {
    const some = renderToStaticMarkup(<AnalyticsPeriodSelect periods={periodStatuses('2026-11-10', TODAY)} value="week" />);
    expect(some.match(/<option /g)).toHaveLength(2); // age 43: weekly and monthly
    expect(some).toContain('value="week" selected');
    expect(some).toContain('Weekly');
    expect(some).toContain('Monthly');
    expect(some).not.toContain('Quarterly');
    expect(some).not.toContain('Yearly');
    expect(renderToStaticMarkup(<AnalyticsPeriodSelect periods={periodStatuses('2026-12-20', TODAY)} value={null} />)).toBe('');
  });
  it('with no period offered it says when weekly unlocks and renders no figures', () => {
    const periods = periodStatuses('2026-12-20', TODAY);
    const h = view(report({ periods, period: null, current: null, previous: null, series: [], channels: [], best: null, listings: [], coverageStart: '2026-12-20', ageDays: 3 }));
    expect(text(h)).toContain('27 Dec 2026');
    expect(text(h)).toMatch(/Not enough history yet/);
    expect(h).not.toContain('an-kpi');
    expect(h).not.toContain('<svg');
    expect(h).not.toContain('<table');
    expect(h).not.toMatch(/NaN|undefined|Infinity/);
  });
  it('with no coverage at all it still shows a friendly message', () => {
    const periods = periodStatuses(null, TODAY);
    const h = view(report({ periods, period: null, current: null, previous: null, series: [], channels: [], best: null, listings: [], coverageStart: null, ageDays: 0 }));
    expect(text(h)).toMatch(/Not enough history yet/);
    expect(h).not.toMatch(/NaN|undefined|Invalid/);
  });
});

describe('C9 a previous total of zero', () => {
  it('shows "new" instead of Infinity or NaN', () => {
    const h = view(report({ current: totals(50, 5, 2), previous: totals(0, 0, 0) }));
    expect(kpi(h, 'Visitors')).toMatch(/an-up[^>]*>new</);
    expect(kpi(h, 'Contact clicks')).toMatch(/>new</);
    expect(h).not.toMatch(/NaN|Infinity|undefined/);
  });
  it('both zero shows a dash, no sign', () => {
    const h = view(report({ current: totals(0, 0, 0), previous: totals(0, 0, 0) }));
    expect(kpi(h, 'Visitors')).toMatch(/an-flat[^>]*>—</);
    expect(h).not.toMatch(/NaN|Infinity/);
  });
});

describe('C10 the best card', () => {
  it('shows name, visitors, contacts and likes, and the heading is for a product', () => {
    const h = view(report());
    expect(text(h)).toContain('Best product this week');
    expect(text(h)).toContain('Blue pottery vase');
    const card = /an-best.*?<\/section>/s.exec(h)![0];
    expect(text(card)).toMatch(/Visitors\s*40|40\s*Visitors/);
    expect(text(card)).toMatch(/Contact clicks/);
    expect(text(card)).toMatch(/Likes/);
    expect(text(card)).toContain('Product');
  });
  it('a workshop best says "Best workshop this week" and has no likes figure', () => {
    const h = view(report({ best: { ...workshop(), windowDays: 7 } }));
    expect(text(h)).toContain('Best workshop this week');
    expect(text(h)).not.toContain('Best product this week');
    const card = /an-best.*?<\/section>/s.exec(h)![0];
    expect(text(card)).toContain('Block printing class');
    expect(text(card)).not.toMatch(/Likes/);
  });
  it('no best means no best card', () => {
    const h = view(report({ best: null }));
    expect(h).not.toContain('Best product this week');
    expect(h).not.toContain('Best workshop this week');
  });
});

describe('C11 workshop rows', () => {
  it('show "—" for likes and time on page; a product with 0 likes shows 0', () => {
    const h = view(report({ listings: [workshop(), product({ id: 'p2', name: 'Zero likes', likes: 0, avgSeconds: 75 })] }));
    const row = (name: string) => new RegExp(`<tr[^>]*>(?:(?!</tr>).)*${name}.*?</tr>`, 's').exec(h)![0];
    const cells = (r: string) => [...r.matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map(m => text(m[1]).trim());
    const w = cells(row('Block printing class'));
    expect(w.slice(-2)).toEqual(['—', '—']);
    const p = cells(row('Zero likes'));
    expect(p.slice(-2)).toEqual(['0', '1 m 15 s']);
    expect(text(h)).toContain('Listing performance');
  });
  it('shows a per-listing change when there is a previous figure, and "new" for a zero previous', () => {
    const h = view(report({ listings: [product({ visitors: 10, visitorsPrev: 0 }), workshop({ visitors: 15, visitorsPrev: 20 })] }));
    expect(h).toMatch(/an-up[^>]*>new</);
    expect(h).toMatch(/an-down[^>]*>−25%/);
  });
});

describe('C11b every metric cell carries its label (the phone layout names each figure from data-label)', () => {
  const body = (h: string) => /<tbody.*?<\/tbody>/s.exec(h)![0];
  const cellLabels = (r: string) => [...r.matchAll(/<td([^>]*)>/g)].map(m => /data-label="([^"]*)"/.exec(m[1])?.[1] ?? null);
  it('with a change column: name cell unlabelled, then Visitors, Change, Contacts, Likes, Time on page, once each, in the header order', () => {
    const h = view(report());
    const heads = [...h.matchAll(/<th[^>]*>(.*?)<\/th>/g)].map(m => m[1]);
    for (const tr of body(h).match(/<tr.*?<\/tr>/gs)!) {
      expect(cellLabels(tr)).toEqual([null, ...heads.slice(1)]);
      expect(cellLabels(tr)).toEqual([null, 'Visitors', 'Change', 'Contacts', 'Likes', 'Time on page']);
    }
  });
  it('without a change column there is no Change label', () => {
    const periods = periodStatuses('2026-12-10', TODAY);
    const h = view(report({ periods, previous: null, series: days(7), coverageStart: '2026-12-10', ageDays: 13, listings: [{ ...product(), visitorsPrev: null }] }));
    expect(cellLabels(body(h))).toEqual([null, 'Visitors', 'Contacts', 'Likes', 'Time on page']);
  });
  it('a workshop row keeps its Likes and Time on page labels, with a dash as the value', () => {
    const h = view(report({ listings: [workshop()] }));
    expect(h).toMatch(/data-label="Likes">—<\/td>/);
    expect(h).toMatch(/data-label="Time on page">—<\/td>/);
  });
  it('keeps the table semantics explicit, so a phone layout built on display: block still reads as a table', () => {
    const h = view(report());
    expect(h).toMatch(/<table[^>]*role="table"/);
    expect(h).toMatch(/<th[^>]*scope="col"[^>]*role="columnheader"/);
    expect(body(h)).toMatch(/<tr[^>]*role="row"/);
    expect(body(h)).toMatch(/<td[^>]*role="cell"/);
  });
});

describe('C12 the notes for admins', () => {
  it('render only when preview is true', () => {
    expect(text(view(report(), false))).not.toContain('How the numbers are worked out');
    const h = text(view(report(), true));
    expect(h).toContain('How the numbers are worked out');
    expect(h).toMatch(/visitor-days/);
    expect(h).toMatch(/purchases/);
  });
  it('are also shown in preview when there is not enough history', () => {
    const periods = periodStatuses('2026-12-20', TODAY);
    const h = text(view(report({ periods, period: null, current: null, previous: null, series: [], channels: [], best: null, listings: [] }), true));
    expect(h).toContain('How the numbers are worked out');
  });
});

describe('C13 a seller with no activity', () => {
  it('renders without NaN, undefined or empty headings', () => {
    const zero = totals(0, 0, 0);
    const h = view(report({ current: zero, previous: zero, series: days(14).map(d => ({ ...d, visitors: 0, contacts: 0, likes: 0 })), channels: [], best: null, listings: [] }), true);
    expect(h).not.toMatch(/NaN|undefined|Infinity|null/);
    expect(h).not.toMatch(/<h[1-6][^>]*>\s*<\/h[1-6]>/);
    expect(text(h)).toContain('No contact clicks');
    expect(text(h)).toContain('No listings');
    expect(h).toContain('<svg');
  });
});

describe('the trend chart', () => {
  it('has Visitors and Contacts buttons as real buttons with aria-pressed, an accessible svg and a split marker', () => {
    const h = view(report());
    expect(h).toMatch(/<button[^>]*aria-pressed="true"[^>]*>Visitors<\/button>/);
    expect(h).toMatch(/<button[^>]*aria-pressed="false"[^>]*>Contacts<\/button>/);
    expect(h).toMatch(/<svg[^>]*role="img"[^>]*aria-label="[^"]*7 days[^"]*"[^>]*viewBox="/);
    expect(h).toContain('an-split');
  });
  it('offers Likes only when the series has likes', () => {
    expect(view(report())).toMatch(/>Likes<\/button>/);
    const none = view(report({ series: days(14).map(d => ({ ...d, likes: 0 })) }));
    expect(none).not.toMatch(/>Likes<\/button>/);
    expect(none).toMatch(/>Contacts<\/button>/);
  });
  it('draws no split marker when there is only the current period', () => {
    const h = view(report({ previous: null, series: days(7), periods: periodStatuses('2026-12-10', TODAY), listings: [product({ visitorsPrev: null })] }));
    expect(h).not.toContain('an-split');
  });
});

describe('the Likes figure and the trend section name', () => {
  it('a seller with only workshops sees a dash for Likes, with the reason, and the other three figures as usual', () => {
    const h = view(report({ listings: [workshop(), workshop({ id: 'w2', name: 'Second class' })], best: { ...workshop(), windowDays: 7 }, series: days(14).map(d => ({ ...d, likes: 0 })), current: totals(120, 18, 0), previous: totals(100, 20, 0) }));
    const likes = kpi(h, 'Likes').split('<section')[0]; // the last figure: stop where the trend card starts
    expect(text(likes)).toContain('—');
    expect(text(likes)).toContain('Workshops cannot be liked.');
    expect(text(likes)).not.toMatch(/\b0\b/);
    expect(likes).not.toMatch(/an-(up|down|flat)/);
    expect(h.match(/class="an-kpi"/g)).toHaveLength(4);
    expect(text(kpi(h, 'Visitors'))).toContain('120');
  });
  it('a seller with a product still sees the number, 0 included', () => {
    const h = view(report({ listings: [product(), workshop()], current: totals(120, 18, 0), previous: totals(100, 20, 0) }));
    expect(text(kpi(h, 'Likes'))).toMatch(/Likes\s+0\b/);
    expect(text(kpi(h, 'Likes'))).not.toContain('Workshops cannot be liked.');
  });
  it('the trend section is named by its heading, not by a second label saying the same', () => {
    const h = view(report());
    expect(h).not.toContain('aria-label="Daily trend"');
    const m = /<section[^>]*aria-labelledby="([^"]+)"[^>]*>(?:(?!<\/section>).)*?<h2 id="\1">Daily trend<\/h2>/s.exec(h);
    expect(m).not.toBeNull();
  });
});

describe('channels and totals', () => {
  it('lists channels with readable names and a share', () => {
    const t = text(view(report()));
    expect(t).toContain('How buyers get in touch');
    expect(t).toContain('WhatsApp');
    expect(t).toContain('10 · 56%');
    expect(t).toContain('Copied');
  });
  it('does not label listing rows as parts of the total', () => {
    expect(text(view(report()))).not.toMatch(/of the total|share of total/i);
  });
});

describe('the trend chart axis uses whole, evenly spaced, distinct ticks', () => {
  it.each([0, 1, 2, 3, 4, 5, 17, 100, 1234])('niceAxis(%i): integer, strictly increasing, even, distinct once formatted, top >= max', max => {
    const { step, top } = niceAxis(max);
    const t = [0, 1, 2, 3, 4].map(k => step * k);
    expect(t.every(Number.isInteger)).toBe(true);
    expect(t.every((v, i) => i === 0 || v > t[i - 1])).toBe(true);
    expect(new Set(t.map(fmtInt)).size).toBe(5);
    expect(top).toBe(t[4]);
    expect(top).toBeGreaterThanOrEqual(max);
  });
  it('niceAxis(0) is 0 to 4 in steps of 1', () => expect(niceAxis(0)).toEqual({ step: 1, top: 4 }));
  const axis = (h: string) => [...(/an-yaxis.*?<\/div>/s.exec(h)?.[0] ?? '').matchAll(/<span>(.*?)<\/span>/g)].map(m => m[1]);
  it('a chart with no activity reads 4, 3, 2, 1, 0', () => {
    const zero = days(14).map(d => ({ ...d, visitors: 0, contacts: 0, likes: 0 }));
    expect(axis(view(report({ series: zero })))).toEqual(['4', '3', '2', '1', '0']);
  });
  it('a chart that peaks at 2 has five distinct labels', () => {
    const two = days(14).map((d, i) => ({ ...d, visitors: i % 3, contacts: 0, likes: 0 }));
    const labels = axis(view(report({ series: two })));
    expect(labels).toHaveLength(5);
    expect(new Set(labels).size).toBe(5);
  });
});
