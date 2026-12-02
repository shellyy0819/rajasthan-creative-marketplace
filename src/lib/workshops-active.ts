import { listWorkshops } from './catalog';

/** How long the answer is remembered. The popup only uses it to order two buttons, so a minute of staleness is harmless. */
export const ACTIVE_TTL_MS = 60_000;
let cache: { at: number; any: boolean } | null = null;

/**
 * Is any workshop on? The same list the workshops page shows by default: approved listings that have not ended (an online class with no end date stays on).
 * Remembered for a minute in this server process, like the fair's open flag, so asking on every page costs no database round trip.
 * If the list cannot be read the answer is true (the usual button order) and nothing is remembered.
 */
export async function hasActiveWorkshops(): Promise<boolean> {
  if (cache && Date.now() - cache.at < ACTIVE_TTL_MS) return cache.any;
  try {
    const any = (await listWorkshops()).length > 0;
    cache = { at: Date.now(), any };
    return any;
  } catch { return true; }
}

/** Test helper: forget the remembered answer. */
export const __resetActiveWorkshops = () => { cache = null; };
