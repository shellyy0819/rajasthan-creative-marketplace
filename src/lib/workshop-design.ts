import { eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { appSettings } from '../db/schema';
import type { AppSession } from './authz';
import { bad, obj, oneOf } from './validate';

/** Which design the workshop pages (in-person listings and online classes) use: the one it has today, or the new taped one. */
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

/** Name of the cookie that holds an admin's request to preview the taped design while the site setting is still `current`. */
export const DESIGN_PREVIEW_COOKIE = 'rr_workshop_design_preview';

/**
 * Which design one request gets. When the setting is `taped` everyone gets it. Otherwise only an active admin carrying the preview
 * cookie does, and `previewing` is true so the page can say so. Anyone else, or any other cookie value, gets `current`.
 */
export function chooseDesign(live: WorkshopDesign, cookie: string | undefined, session: AppSession): { design: WorkshopDesign; previewing: boolean } {
  if (live === 'taped') return { design: 'taped', previewing: false };
  if (cookie === 'taped' && session?.user?.role === 'admin' && session.user.active !== false) return { design: 'taped', previewing: true };
  return { design: 'current', previewing: false };
}
