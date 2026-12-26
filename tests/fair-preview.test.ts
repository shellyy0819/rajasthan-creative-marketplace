import { describe, it, expect } from 'vitest';
import { isFairPreviewSearch, previewDate, previewQuery, settingsFromPreview, type PreviewSettings } from '@/lib/fair-preview';
import { DEFAULT_MELA } from '@/lib/fair-mela';

const saved: PreviewSettings = { enabled: true, source: 'sample', mela: null };
const params = (q: string) => Object.fromEntries(new URLSearchParams(q));

describe('fair preview link', () => {
  it('round-trips the form values: open, source and the five Pushkar dates', () => {
    const s: PreviewSettings = { enabled: false, source: 'real', mela: DEFAULT_MELA };
    expect(settingsFromPreview(params(previewQuery(s)), saved)).toEqual(s);
  });
  it('round-trips "no Pushkar week" over a saved week', () => {
    const q = previewQuery({ enabled: true, source: 'sample', mela: null });
    expect(settingsFromPreview(params(q), { ...saved, mela: DEFAULT_MELA }).mela).toBeNull();
  });
  it('always carries preview=1 so analytics and the page can tell', () => {
    expect(isFairPreviewSearch(`?${previewQuery(saved)}`)).toBe(true);
    for (const s of ['', '?preview=0', '?preview=true', '?day=2026-11-18']) expect(isFairPreviewSearch(s)).toBe(false);
  });
  it('anything the link leaves out or gets wrong stays as saved', () => {
    const base: PreviewSettings = { enabled: false, source: 'real', mela: DEFAULT_MELA };
    expect(settingsFromPreview({ preview: '1' }, base)).toEqual(base);
    expect(settingsFromPreview({ open: 'maybe', source: 'nope', mela: 'perhaps' }, base)).toEqual(base);
  });
  it('Pushkar dates that do not hold together mean no Pushkar week, as when saved', () => {
    const q = params(previewQuery({ enabled: true, source: 'sample', mela: DEFAULT_MELA }));
    expect(settingsFromPreview({ ...q, t1: '2026-12-31' }, saved).mela).toBeNull();   // trading runs past the cultural days
    expect(settingsFromPreview({ ...q, p: 'not-a-date' }, saved).mela).toBeNull();
    expect(settingsFromPreview({ ...q, t0: undefined }, saved).mela).toBeNull();
  });
  it('takes the first value when a parameter is repeated', () => {
    expect(settingsFromPreview({ open: ['0', '1'], source: ['real', 'sample'] }, saved)).toMatchObject({ enabled: false, source: 'real' });
  });
  it('pretends the first day of the chosen part of the week, nothing for today or without a week', () => {
    expect(previewDate('trade', DEFAULT_MELA)).toBe(DEFAULT_MELA.trade[0]);
    expect(previewDate('culture', DEFAULT_MELA)).toBe(DEFAULT_MELA.culture[0]);
    expect(previewDate('purnima', DEFAULT_MELA)).toBe(DEFAULT_MELA.purnima);
    expect(previewDate('today', DEFAULT_MELA)).toBeNull();
    expect(previewDate('trade', null)).toBeNull();
    expect(params(previewQuery({ enabled: true, source: 'sample', mela: DEFAULT_MELA }, 'purnima')).day).toBe(DEFAULT_MELA.purnima);
    expect(params(previewQuery({ enabled: true, source: 'sample', mela: null }, 'purnima')).day).toBeUndefined();
  });
});
