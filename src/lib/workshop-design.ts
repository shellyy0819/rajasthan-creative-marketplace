import { eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { appSettings } from '../db/schema';
import { bad, obj, oneOf } from './validate';

/** Which design the in-person workshop page uses: the one it has today, or the new taped one. */
export type WorkshopDesign = 'current' | 'taped';
export const WORKSHOP_DESIGNS: readonly WorkshopDesign[] = ['current', 'taped'];
/** Until an admin switches it on the Settings page, the workshop page keeps its current design. */
export const DEFAULT_WORKSHOP_DESIGN: WorkshopDesign = 'current';

export async function getWorkshopDesignSetting(): Promise<{ design: WorkshopDesign }> {
  const [row] = await getDb().select().from(appSettings).where(eq(appSettings.key, 'workshop_design'));
  const v = (row?.value as { design?: unknown } | undefined)?.design;
  return { design: v === 'current' || v === 'taped' ? v : DEFAULT_WORKSHOP_DESIGN };
}

const TTL_MS = 15_000;
let cache: { at: number; design: WorkshopDesign } | null = null;
export function clearWorkshopDesignCache(): void { cache = null; }

/**
 * The saved design, kept in memory for 15 seconds so a page view does not cost a database read for it. Saving the setting clears it.
 * If it cannot be read the page keeps its current design: a switched-off redesign must never appear because of a database hiccup.
 */
export async function liveWorkshopDesign(): Promise<WorkshopDesign> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.design;
  try {
    const { design } = await getWorkshopDesignSetting();
    cache = { at: Date.now(), design };
    return design;
  } catch { return DEFAULT_WORKSHOP_DESIGN; }
}

export async function saveWorkshopDesign(input: unknown, actorEmail: string): Promise<{ design: WorkshopDesign }> {
  const raw = obj(input);
  if (raw.design === undefined) throw bad('design is required.');
  const value = { design: oneOf(raw.design, 'design', WORKSHOP_DESIGNS) };
  await getDb().insert(appSettings).values({ key: 'workshop_design', value, updatedBy: actorEmail })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedBy: actorEmail, updatedAt: new Date() } });
  clearWorkshopDesignCache();
  return value;
}
