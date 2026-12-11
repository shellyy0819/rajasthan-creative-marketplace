/** Safe for browser code: no database imports. */

/** Sections whose marketing links are tracked: the section page itself and any page under it (/products/some-vase, /cities/jaipur). The home page is tracked too. */
export const LEAD_SECTIONS = ['/trending', '/cities', '/states', '/categories', '/workshops', '/products'] as const;

/** The query keys tracked until an admin changes the list (Dashboard > Leads). */
export const DEFAULT_LEAD_KEYS: readonly string[] = ['marketing_source', 'type'];
export const MAX_LEAD_KEYS = 20;
export const MAX_KEY_LEN = 60;
/** What a query key may be made of. The same rule checks an admin's list and the keys a visitor's link carries. */
export const KEY_OK = /^[A-Za-z0-9_.\-\[\]]+$/;

export const MAX_PATH_LEN = 200;
const MAX_SEGMENTS = 3;
const SEGMENT = /^[A-Za-z0-9._~%\-]+$/;

/** True for "/" and for a tracked section or a page under it. Anything else (dashboard, api, admin, odd characters, "..") is not a lead page. */
export function isLeadPath(path: unknown): path is string {
  if (typeof path !== 'string' || path.length > MAX_PATH_LEN) return false;
  if (path === '/') return true;
  const parts = path.split('/').slice(1);
  if (parts.length === 0 || parts.length > MAX_SEGMENTS) return false;
  if (!parts.every(p => SEGMENT.test(p) && p !== '.' && p !== '..')) return false;
  return (LEAD_SECTIONS as readonly string[]).includes('/' + parts[0]);
}

/** One row of the admin Leads list. */
export type AdminLead = { id: string; createdAt: string; path: string; params: Record<string, string | string[]> };
/** How many leads carry each value of one key: [{ value: 'insta', count: 12 }, …], busiest first. */
export type LeadCount = { value: string; count: number };

/** A key's value as one line of text. */
export const showValue = (v: string | string[] | undefined): string => (v === undefined ? '' : Array.isArray(v) ? v.join(', ') : v);
