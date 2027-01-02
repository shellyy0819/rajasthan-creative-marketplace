export type SearchParams = Record<string, string | string[] | undefined>;

/** The page number: absent means 1; only a plain positive whole number is accepted (anything else is null, which becomes a 404). */
export function pageOf(sp: SearchParams): number | null {
  const v = Array.isArray(sp.page) ? sp.page[0] : sp.page;
  if (v === undefined) return 1;
  return /^[1-9]\d{0,5}$/.test(v) ? Number(v) : null;
}

/** Parameters that only say where a visitor came from. They do not change the list, so they must not make the page `noindex`. */
const TRACKING = /^(utm_[a-z0-9_]+|fbclid|gclid|gbraid|wbraid|msclkid|igshid|igsh|mc_cid|mc_eid|_ga|_gl)$/i;

/** Any other parameter besides `page` (city, sort, source, search) makes this a filtered view, which search engines should not index. */
export const filtered = (sp: SearchParams): boolean => Object.keys(sp).some(k => k !== 'page' && !TRACKING.test(k));
