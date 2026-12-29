import { parseMelaSchedule, type MelaSchedule } from './fair-mela';
import type { FairSource } from './fair-types';

/**
 * Admin preview of /fair: `/fair?preview=1&open=1&source=real&mela=on&t0=..&t1=..&c0=..&c1=..&p=..&day=2026-11-18` shows the fair
 * with the settings form's values before they are saved. Only the page decides who may use it (admins; everyone else is sent to the plain fair);
 * in preview nothing is tracked and nothing is written. This file is pure so the form, the page and analytics can all share it.
 */
export const PREVIEW_PARAM = 'preview';
/** The exhibition settings a preview can try; the same shape as the saved FairSettings. */
export type PreviewSettings = { enabled: boolean; source: FairSource; mela: MelaSchedule | null };
/** Which day of the Pushkar week the preview pretends it is. `today` leaves the real date. */
export type PreviewDay = 'today' | 'trade' | 'culture' | 'purnima';
export const PREVIEW_DAYS: readonly PreviewDay[] = ['today', 'trade', 'culture', 'purnima'];

export const isFairPreviewSearch = (search: string): boolean => new URLSearchParams(search).get(PREVIEW_PARAM) === '1';

/** The pretend date (yyyy-mm-dd) for a day choice, or null for today or when there is no Pushkar week. */
export function previewDate(day: PreviewDay, mela: MelaSchedule | null): string | null {
  if (!mela || day === 'today') return null;
  return day === 'trade' ? mela.trade[0] : day === 'culture' ? mela.culture[0] : mela.purnima;
}

/** The query string (no leading ?) that previews these settings. */
export function previewQuery(s: PreviewSettings, day: PreviewDay = 'today'): string {
  const q = new URLSearchParams({ [PREVIEW_PARAM]: '1', open: s.enabled ? '1' : '0', source: s.source });
  if (s.mela) {
    q.set('mela', 'on');
    q.set('t0', s.mela.trade[0]); q.set('t1', s.mela.trade[1]); q.set('c0', s.mela.culture[0]); q.set('c1', s.mela.culture[1]); q.set('p', s.mela.purnima);
    const d = previewDate(day, s.mela);
    if (d) q.set('day', d);
  } else q.set('mela', 'off');
  return q.toString();
}

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** The settings a preview link asks for; anything it does not say (or says wrongly) stays as it is saved. Pushkar dates that do not hold together mean no Pushkar week, as when saved. */
export function settingsFromPreview(sp: Params, saved: PreviewSettings): PreviewSettings {
  const open = first(sp.open), source = first(sp.source), mela = first(sp.mela);
  return {
    enabled: open === '1' ? true : open === '0' ? false : saved.enabled,
    source: source === 'real' || source === 'sample' ? source : saved.source,
    mela: mela === 'off' ? null : mela === 'on' ? parseMelaSchedule({ trade: [first(sp.t0), first(sp.t1)], culture: [first(sp.c0), first(sp.c1)], purnima: first(sp.p) }) : saved.mela,
  };
}
