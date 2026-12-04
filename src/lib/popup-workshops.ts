import { listWorkshops } from './catalog';
import { pickPopupTiles, type PopupWorkshops } from './popup-tiles';

/** How long the answer is remembered. The popup is a nudge, so a minute of staleness is harmless. */
export const POPUP_WORKSHOPS_TTL_MS = 60_000;
let cache: { at: number; value: PopupWorkshops } | null = null;

/**
 * What the workshops popup shows: whether any workshop is on (the same list the workshops page shows by default: approved, not ended) and up to three pictures
 * of them. With none on it looks at ended workshops that have a photo, and only then asks for them. Remembered for a minute in this server process, like the fair's
 * open flag, so every page does not cost a database round trip. If the list cannot be read the answer is "on, no pictures" (the usual popup) and nothing is remembered.
 */
export async function getPopupWorkshops(): Promise<PopupWorkshops> {
  if (cache && Date.now() - cache.at < POPUP_WORKSHOPS_TTL_MS) return cache.value;
  try {
    const active = await listWorkshops();
    const ended = active.length ? [] : await listWorkshops({ status: 'ended' });
    const value = pickPopupTiles(active, ended);
    cache = { at: Date.now(), value };
    return value;
  } catch { return { active: true, tiles: [] }; }
}

/** Test helper: forget the remembered answer. */
export const __resetPopupWorkshops = () => { cache = null; };
