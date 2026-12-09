import { ApiError } from './errors';
import { signCityRef } from './city-ref';
import { DEFAULT_EXTRA_AREAS, type ExtraArea } from './extra-areas-shared';
import { normalizeQuery } from './search';

/** Photon (komoot) is a free, key-less type-ahead geocoder over OpenStreetMap data. Fair use only; see the README. */
export const PLACES_URL = 'https://photon.komoot.io/api/';
const INDIA_BBOX = '68.1,6.7,97.4,35.7'; // west,south,east,north
const FETCH_LIMIT = 20;
const RESULTS = 6;
const TIMEOUT_MS = 15_000; // Photon has been answering in 10-11 s; a 4 s limit turned every lookup into a 502
const CACHE_TTL_MS = 10 * 60_000;
const CACHE_MAX = 200;
const UNAVAILABLE = () => new ApiError(502, 'Place search is unavailable.');

export type Place = { label: string; name: string; state?: string; ref?: string };
type Props = { osm_id?: unknown; osm_type?: unknown; osm_value?: unknown; name?: unknown; street?: unknown; city?: unknown; district?: unknown; county?: unknown; state?: unknown; countrycode?: unknown };

/** Lower is better: bigger, better-known kinds of place first. */
const KIND_RANK: Record<string, number> = { city: 0, town: 1, suburb: 2, neighbourhood: 2, quarter: 2, locality: 2, village: 3, hamlet: 4 };
const kindOf = (p: Props) => KIND_RANK[str(p.osm_value)] ?? 5;

const CITY_KINDS = new Set(['city', 'town', 'village']);
const AREA_KINDS = new Set(['suburb', 'neighbourhood', 'quarter', 'locality']);
const ANY_KINDS = new Set([...CITY_KINDS, ...AREA_KINDS, 'hamlet']);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** "Name, street, area, state" with repeated parts removed ("Udaipur, Udaipur, Rajasthan" -> "Udaipur, Rajasthan"). */
export function placeLabel(p: Props): string {
  const parts = [str(p.name), str(p.street), str(p.city) || str(p.district) || str(p.county), str(p.state)].filter(Boolean);
  const seen = new Set<string>();
  return parts.filter(x => (seen.has(x.toLowerCase()) ? false : (seen.add(x.toLowerCase()), true))).join(', ');
}

type CacheEntry = { at: number; value: Place[] };
const caches = { plain: new Map<string, CacheEntry>(), city: new Map<string, CacheEntry>(), area: new Map<string, CacheEntry>(), request: new Map<string, CacheEntry>() };
export const clearPlacesCache = () => { caches.plain.clear(); caches.city.clear(); caches.area.clear(); caches.request.clear(); };

/**
 * The extra areas that match what was typed. They go first when the typing is clearly about them (an alias, or words past the city's name:
 * "shaik", "hyderabad sh") and after the ordinary results when it is only the city's name ("hyd", "hyderabad"), so the city itself stays on top.
 */
export function extraAreaMatches(q: string, areas: readonly ExtraArea[] = DEFAULT_EXTRA_AREAS): { top: Place[]; after: Place[] } {
  const needle = normalizeQuery(q).toLowerCase(), out = { top: [] as Place[], after: [] as Place[] };
  if (needle.length < 2) return out;
  for (const { aliases, ...pick } of areas) {
    const name = pick.name.toLowerCase(), alias = aliases.map(a => a.toLowerCase());
    if (!(name.includes(needle) || alias.some(a => a.includes(needle)))) continue;
    const place: Place = { label: pick.state ? `${pick.name}, ${pick.state}` : pick.name, name: pick.name, ...(pick.state ? { state: pick.state } : {}), ref: signCityRef(pick) };
    (alias.some(a => a.startsWith(needle)) || needle.length > name.split(' ')[0].length ? out.top : out.after).push(place);
  }
  return out;
}

/** Place suggestions. For city search the extra areas are added to what Photon finds, and still answer when Photon is down. */
export async function searchPlaces(q: string, fetchImpl: typeof fetch = fetch, opts: { cityOnly?: boolean; areas?: readonly ExtraArea[] } = {}): Promise<Place[]> {
  if (!opts.cityOnly) return searchPhoton(q, fetchImpl, opts);
  const extra = extraAreaMatches(q, opts.areas);
  let found: Place[];
  try { found = await searchPhoton(q, fetchImpl, opts); }
  catch (e) { if (extra.top.length + extra.after.length) return [...extra.top, ...extra.after]; throw e; }
  const seen = new Set<string>();
  return [...extra.top, ...found, ...extra.after].filter(p => (seen.has(p.label.toLowerCase()) ? false : (seen.add(p.label.toLowerCase()), true)));
}

/** For the admin's area search: suburbs and neighbourhoods (the kinds the City field leaves out), each with the signed reference that adds it. */
export const searchAreas = (q: string, fetchImpl: typeof fetch = fetch): Promise<Place[]> => searchPhoton(q, fetchImpl, { areaOnly: true });
/** For a seller adding a place the City field did not offer: cities, towns, villages, hamlets, suburbs and neighbourhoods, each with the signed reference that adds it. */
export const searchPlacesToRequest = (q: string, fetchImpl: typeof fetch = fetch): Promise<Place[]> => searchPhoton(q, fetchImpl, { anyPlace: true });

async function searchPhoton(q: string, fetchImpl: typeof fetch, opts: { cityOnly?: boolean; areaOnly?: boolean; anyPlace?: boolean }): Promise<Place[]> {
  const needle = normalizeQuery(q);
  if (needle.length < 2) return [];
  const areaOnly = !!opts.areaOnly, anyPlace = !!opts.anyPlace, cityOnly = !!opts.cityOnly || areaOnly || anyPlace;
  const cache = anyPlace ? caches.request : areaOnly ? caches.area : cityOnly ? caches.city : caches.plain;
  const key = needle.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;

  const url = new URL(PLACES_URL);
  url.search = new URLSearchParams({ q: needle, limit: String(FETCH_LIMIT), lang: 'en', bbox: INDIA_BBOX }).toString();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let features: unknown;
  try {
    const res = await fetchImpl(url.toString(), { signal: ctrl.signal, headers: { 'user-agent': 'Craftofy/1.0 (marketplace place suggestions)', accept: 'application/json' } });
    if (!res.ok) throw UNAVAILABLE();
    features = ((await res.json()) as { features?: unknown })?.features;
  } catch (e) {
    throw e instanceof ApiError ? e : UNAVAILABLE();
  } finally {
    clearTimeout(timer);
  }
  if (!Array.isArray(features)) throw UNAVAILABLE();

  const found: (Place & { kind: number })[] = [];
  for (const f of features as { properties?: Props | null; geometry?: { coordinates?: unknown } | null }[]) {
    const p = f?.properties;
    if (!p || typeof p !== 'object' || p.countrycode !== 'IN') continue;
    const label = placeLabel(p);
    const name = str(p.name);
    if (!label || !name) continue;
    let ref: string | undefined;
    if (cityOnly) {
      if (!(anyPlace ? ANY_KINDS : areaOnly ? AREA_KINDS : CITY_KINDS).has(str(p.osm_value))) continue;
      const c = f.geometry?.coordinates;
      const osmType = str(p.osm_type);
      if (!Array.isArray(c) || typeof c[0] !== 'number' || typeof c[1] !== 'number' || !Number.isFinite(c[0]) || !Number.isFinite(c[1])
        || typeof p.osm_id !== 'number' || !osmType) continue;
      ref = signCityRef({ osmType, osmId: p.osm_id, name, ...(str(p.state) ? { state: str(p.state) } : {}), lat: c[1], lng: c[0] });
    }
    found.push({ label, name, kind: kindOf(p), ...(str(p.state) ? { state: str(p.state) } : {}), ...(ref ? { ref } : {}) });
  }
  // Rajasthan first (the marketplace's home), then the rest of India; within each, names that start with what was typed,
  // then cities and towns before villages and landmarks. Array.sort is stable, so Photon's own relevance order breaks ties.
  const typed = needle.toLowerCase();
  const starts = (p: Place) => Number(p.name.toLowerCase().startsWith(typed));
  const ordered = found.map((p, i) => ({ p, i })).sort((a, b) =>
    Number(b.p.state === 'Rajasthan') - Number(a.p.state === 'Rajasthan') || starts(b.p) - starts(a.p) || a.p.kind - b.p.kind || a.i - b.i).map(x => x.p);
  const seen = new Set<string>();
  const value: Place[] = ordered.filter(p => (seen.has(p.label.toLowerCase()) ? false : (seen.add(p.label.toLowerCase()), true)))
    .slice(0, RESULTS).map(({ label, name, state, ref }) => ({ label, name, ...(state ? { state } : {}), ...(ref ? { ref } : {}) }));

  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(key, { at: Date.now(), value });
  return value;
}
