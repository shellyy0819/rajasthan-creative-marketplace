/** Safe for browser code: no database imports. */

/** Sections whose marketing links are tracked: the section page itself and any page under it (/products/some-vase, /cities/jaipur). The home page is tracked too. */
export const LEAD_SECTIONS = ['/trending', '/cities', '/states', '/categories', '/workshops', '/products'] as const;

/** A visit becomes a lead when its URL carries this key. Every other key on the same URL is stored with it. */
export const LEAD_TRIGGER_KEY = 'marketing_source';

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
