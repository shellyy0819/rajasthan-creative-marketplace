import { artKind, type ArtKind } from './class-page';
import { workshopSlug } from './catalog-shared';
import type { Workshop } from './types';

/**
 * The three pictures in the workshops popup. Pure and client-safe: the server picks them from the workshop list and hands the result to the popup.
 * A tile carries only what is public on the workshop's own card (title, host, city, date, first photo): no contact details, ever.
 */
export const MAX_TILES = 3;
export type PopupTile = {
  /** `workshop`: a real listing. `idea`: a topic illustration shown when there is no workshop picture to show. */
  kind: 'workshop' | 'idea';
  /** The public workshop id (w12), sent with the click event. Empty for an idea or a past workshop. */
  id: string;
  /** The workshop's page. Null for a past workshop or an idea: those are not links. */
  href: string | null;
  title: string;
  meta: string;
  /** The host's name, shown in the small tag on the photo. Empty when there is no photo. */
  host: string;
  /** The workshop's first photo (its cover); null shows the topic illustration instead. */
  image: string | null;
  art: ArtKind;
};
export type PopupWorkshops = { active: boolean; tiles: PopupTile[] };

export const IDEA_TILES: PopupTile[] = ([['Crochet', 'crochet'], ['Painting', 'painting'], ['Resin art', 'resin']] as const)
  .map(([title, art]) => ({ kind: 'idea', id: '', href: null, title, meta: '', host: '', image: null, art }));

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const isClass = (w: Workshop) => w.kind === 'class' || w.mode === 'online';

/** "Sun 6 Dec · Jaipur"; an online class says "Online class"; one that has ended says "Past workshop · Jaipur" (or "Past class"). */
export function tileMeta(w: Workshop, past: boolean): string {
  if (isClass(w)) return past ? 'Past class' : 'Online class';
  if (past) return w.city ? `Past workshop · ${w.city}` : 'Past workshop';
  const d = new Date(`${w.date}T00:00:00Z`);
  const day = `${DAY[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH[d.getUTCMonth()]}`;
  return w.city ? `${day} · ${w.city}` : day;
}

/** Up to three, a different topic each where there are enough, the rest filled from repeats, in the order given. */
function pick(ordered: Workshop[]): Workshop[] {
  const seen = new Set<string>(), out: Workshop[] = [];
  for (const w of ordered) {
    const key = w.topic?.slug ?? `kind:${w.kind}`;
    if (seen.has(key)) continue;
    seen.add(key); out.push(w);
    if (out.length === MAX_TILES) return out;
  }
  for (const w of ordered) {
    if (!out.includes(w)) out.push(w);
    if (out.length === MAX_TILES) break;
  }
  return out;
}

const tile = (w: Workshop, past: boolean): PopupTile => {
  const image = w.images[0] ?? null;
  return {
    kind: 'workshop', id: w.id, href: past ? null : `/workshops/${workshopSlug(w)}`, title: w.title, meta: tileMeta(w, past),
    host: image ? w.host : '', image, art: artKind(w),
  };
};

/**
 * `active`: workshops that have not ended. Photos first, soonest first, then those without a photo.
 * `ended`: ended workshops, most recent first; only used when nothing is on, and only those with a photo.
 * With nothing to show at all the tiles are three topic illustrations.
 */
export function pickPopupTiles(active: Workshop[], ended: Workshop[]): PopupWorkshops {
  if (active.length) {
    const byDate = (a: Workshop, b: Workshop) => a.date.localeCompare(b.date);
    const ordered = [...active.filter(w => w.images.length).sort(byDate), ...active.filter(w => !w.images.length).sort(byDate)];
    return { active: true, tiles: pick(ordered).map(w => tile(w, false)) };
  }
  const past = pick(ended.filter(w => w.images.length));
  return { active: false, tiles: past.length ? past.map(w => tile(w, true)) : IDEA_TILES };
}
