/**
 * What the page a visitor clicked from already knows about a city or state (its name, and for a city its state), kept for the moment between the click and the
 * place page arriving, so the page's trail and heading show the real name at once instead of placeholders. Kept in memory and in sessionStorage (so a reload of
 * the loading screen still has it); both are best effort: a page opened directly has none, and then the frame is placeholders.
 */
export type PlacePreview = { kind: 'city' | 'state'; name: string; /** A city's state. */ state?: string; stateSlug?: string };

const KEY = 'place-preview:';
const mem = new Map<string, PlacePreview>();
const MAX = 40;

export function rememberPlacePreview(path: string, preview: PlacePreview): void {
  if (mem.size >= MAX) mem.delete(mem.keys().next().value as string);
  mem.set(path, preview);
  try { sessionStorage.setItem(KEY + path, JSON.stringify(preview)); } catch { /* storage blocked: the in-memory copy is enough */ }
}

/** The same object on every call for one path (React compares snapshots by identity), read from storage once. */
export function readPlacePreview(path: string): PlacePreview | undefined {
  const hit = mem.get(path);
  if (hit) return hit;
  try {
    const raw = sessionStorage.getItem(KEY + path);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as PlacePreview;
    mem.set(path, parsed);
    return parsed;
  } catch { return undefined; }
}
