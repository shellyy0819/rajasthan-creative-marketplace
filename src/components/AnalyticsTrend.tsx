'use client';
import { useState } from 'react';
import { fmtDay, fmtInt } from '@/lib/analytics-format';
import type { AnalyticsReport } from '@/lib/seller-analytics';
import './SellerAnalytics.css';

type Metric = 'visitors' | 'contacts' | 'likes';
const METRICS: { key: Metric; button: string; one: string; many: string }[] = [
  { key: 'visitors', button: 'Visitors', one: 'visitor', many: 'visitors' },
  { key: 'contacts', button: 'Contacts', one: 'contact click', many: 'contact clicks' },
  { key: 'likes', button: 'Likes', one: 'like', many: 'likes' },
];
const STEPS = [1, 2, 5];

/** Four equal whole-number steps up to a round maximum, so the axis has 0 and four distinct labelled lines (the step is never below 1). */
export function niceAxis(max: number): { step: number; top: number } {
  const raw = Math.max(max, 1) / 4;
  const pow = Math.max(1, 10 ** Math.floor(Math.log10(raw)));
  const step = (STEPS.map(s => s * pow).find(s => s >= raw) ?? 10 * pow);
  return { step, top: step * 4 };
}

/**
 * The daily line of one metric. With a comparison the series holds the period and the one before it, and a dashed marker splits them.
 * Plain SVG for the line and grid (stretched to the box, strokes stay thin), HTML for every label so text keeps its size on a phone.
 */
export function AnalyticsTrend({ series, days, showChange }: { series: AnalyticsReport['series']; days: number; showChange: boolean }) {
  const [metric, setMetric] = useState<Metric>('visitors');
  const [hover, setHover] = useState<number | null>(null);
  const hasLikes = series.some(d => d.likes > 0);
  const offered = METRICS.filter(m => m.key !== 'likes' || hasLikes);
  const active = offered.find(m => m.key === metric) ?? offered[0];
  const values = series.map(d => d[active.key]);
  const { step, top } = niceAxis(Math.max(0, ...values));
  const last = Math.max(series.length - 1, 1);
  const x = (i: number) => (i / last) * 100;
  const y = (v: number) => 100 - (v / top) * 100;
  const points = values.map((v, i) => `${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(' ');
  const splitAt = showChange && series.length > days ? series.length - days : null; // first day of the current period
  const splitX = splitAt === null ? null : x(splitAt - 0.5);
  const withYear = days > 90;
  const pick = (i: number) => setHover(Math.min(Math.max(i, 0), series.length - 1));
  const hovered = hover === null ? null : series[hover];
  const tipValue = hovered ? hovered[active.key] : 0;
  const tipRest = hovered ? ` ${tipValue === 1 ? active.one : active.many}, ${fmtDay(hovered.day)}` : '';

  return (
    <div className="an-trend">
      <div className="an-trend-head">
        <div>
          <h2 id="an-trend-h">Daily trend</h2>
          <p className="an-note">{showChange ? `The last ${days} days and the ${days} before, side by side.` : `The last ${days} days.`}</p>
        </div>
        <div className="an-metrics" role="group" aria-label="Metric">
          {offered.map(m => (
            <button key={m.key} type="button" aria-pressed={m.key === active.key} onClick={() => { setMetric(m.key); setHover(null); }}>{m.button}</button>
          ))}
        </div>
      </div>
      <div className="an-plot-row">
        <div className="an-yaxis" aria-hidden="true">
          {[4, 3, 2, 1, 0].map(k => <span key={k}>{fmtInt(step * k)}</span>)}
        </div>
        <div className="an-plot" tabIndex={0} role="group" aria-label={`${active.button} by day. Use the left and right arrow keys to read each day.`}
          onPointerMove={e => { const r = e.currentTarget.getBoundingClientRect(); if (r.width > 0) pick(Math.round(((e.clientX - r.left) / r.width) * last)); }}
          onPointerLeave={() => setHover(null)}
          onBlur={() => setHover(null)}
          onKeyDown={e => {
            if (e.key === 'ArrowRight') { e.preventDefault(); pick((hover ?? -1) + 1); }
            else if (e.key === 'ArrowLeft') { e.preventDefault(); pick((hover ?? series.length) - 1); }
            else if (e.key === 'Escape') setHover(null);
          }}>
          <svg role="img" aria-label={`${active.button} per day, the last ${days} days${showChange ? ` and the ${days} before` : ''}`} viewBox="0 0 100 100" preserveAspectRatio="none">
            {[0, 1, 2, 3, 4].map(k => <line key={k} className="an-grid" x1="0" x2="100" y1={k * 25} y2={k * 25} />)}
            {splitX !== null && <line className="an-split" x1={splitX} x2={splitX} y1="0" y2="100" />}
            <polyline className="an-line" points={points} fill="none" />
          </svg>
          {splitX !== null && <span className="an-split-label an-split-before" aria-hidden="true" style={{ right: `${100 - splitX}%` }}>Before</span>}
          {splitX !== null && <span className="an-split-label an-split-now" aria-hidden="true" style={{ left: `${splitX}%` }}>{`Last ${days} days`}</span>}
          {hovered && hover !== null && (
            <>
              <span className="an-dot" aria-hidden="true" style={{ left: `${x(hover)}%`, top: `${y(hovered[active.key])}%` }} />
              <div className={`an-tip${x(hover) < 15 ? ' an-tip-start' : x(hover) > 85 ? ' an-tip-end' : ''}`} aria-hidden="true" style={{ left: `${x(hover)}%` }}>
                <b>{fmtInt(tipValue)}</b>{tipRest}
              </div>
            </>
          )}
          {/* Always in the page, so a screen reader announces the text each time it changes; the visible tip above is hidden from it. */}
          <span className="sr-only" role="status" aria-live="polite">{hovered ? `${fmtInt(tipValue)}${tipRest}` : ''}</span>
        </div>
      </div>
      {series.length > 0 && (
        <div className="an-xaxis" aria-hidden="true">
          <span>{fmtDay(series[0].day, withYear)}</span>
          <span>{fmtDay(series[series.length - 1].day, withYear)}</span>
        </div>
      )}
    </div>
  );
}
