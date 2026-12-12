import { and, eq, exists, isNull, or, sql } from 'drizzle-orm';
import { getDb, type Q } from '../db/client';
import { cities, products, workshops, type CityRow } from '../db/schema';
import { slugify } from './slug';
import { ApiError } from './errors';
import { verifyCityRef } from './city-ref';

export type City = { id: number; name: string; state?: string; slug: string; lat?: number; lng?: number };

export const LAUNCH_CITIES: readonly { name: string; state: 'Rajasthan'; lat: number; lng: number }[] = [
  { name: 'Udaipur', state: 'Rajasthan', lat: 24.5854, lng: 73.7125 },
  { name: 'Jaipur', state: 'Rajasthan', lat: 26.9124, lng: 75.7873 },
  { name: 'Jodhpur', state: 'Rajasthan', lat: 26.2389, lng: 73.0243 },
];

const toCity = (r: CityRow): City => ({
  id: r.id, name: r.name, slug: r.slug,
  ...(r.state ? { state: r.state } : {}),
  ...(r.lat != null ? { lat: r.lat } : {}),
  ...(r.lng != null ? { lng: r.lng } : {}),
});

/** Great-circle distance in kilometres. */
export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

const slugTaken = async (q: Q, slug: string) => (await q.select({ id: cities.id }).from(cities).where(eq(cities.slug, slug)).limit(1)).length > 0;

/** First city to claim a bare slug keeps it; a namesake gets `<name>-<state>`, then `<name>-<state>-<osmId>`. */
async function freeSlug(q: Q, name: string, state: string | undefined, osmId?: number): Promise<string> {
  const base = slugify(name) || 'city';
  const candidates = [base, ...(state ? [slugify(`${name} ${state}`)] : [])];
  for (const c of candidates) if (c && !(await slugTaken(q, c))) return c;
  const tail = `${candidates[candidates.length - 1]}-${osmId ?? Date.now()}`;
  let slug = tail;
  for (let i = 2; await slugTaken(q, slug); i++) slug = `${tail}-${i}`;
  return slug;
}

/**
 * City pages that existed as a second row of the same place and were merged into the first (Mumbai and Udaipur were listed twice, 12 Dec 2026).
 * The old address sends visitors and search engines to the surviving page, and only while no city holds that slug: a real city never gets shadowed.
 */
export const RETIRED_CITY_SLUGS: Readonly<Record<string, string>> = { 'mumbai-maharashtra': 'mumbai', 'udaipur-rajasthan': 'udaipur' };

/** Same name and state within this distance is one place found under two OSM ids, not two cities. */
const SAME_PLACE_KM = 50;

/** Idempotent on (osmType, osmId), and on name + state + nearby position. */
export async function upsertCity(
  tx: Q,
  p: { osmType: string; osmId: number; name: string; state?: string; lat: number; lng: number },
): Promise<City> {
  const byOsm = () => tx.select().from(cities).where(and(eq(cities.osmType, p.osmType), eq(cities.osmId, p.osmId))).limit(1);
  const [existing] = await byOsm();
  if (existing) return toCity(existing);

  // Adopt a launch/legacy row with the same name that has no OSM identity yet. The `osm_id is null` guard on the
  // UPDATE keeps a concurrent adopter from being overwritten: if it loses the race, 0 rows update and we insert.
  const [legacy] = await tx.select().from(cities).where(and(
    isNull(cities.osmId), sql`lower(${cities.name}) = lower(${p.name})`,
    p.state ? or(isNull(cities.state), sql`lower(${cities.state}) = lower(${p.state})`) : sql`true`,
  )).orderBy(cities.id).limit(1);
  if (legacy) {
    const [r] = await tx.update(cities).set({
      osmType: p.osmType, osmId: p.osmId, state: legacy.state ?? p.state ?? null,
      lat: legacy.lat ?? p.lat, lng: legacy.lng ?? p.lng,
    }).where(and(eq(cities.id, legacy.id), isNull(cities.osmId))).returning();
    if (r) return toCity(r);
  }

  // The same place can come back under another OSM id (a city's node, then its relation). Same name and state, and close by
  // (or without coordinates to tell them apart), is that same city: reuse its row instead of making a second "Mumbai".
  // Far-apart namesakes in one state (two Rampurs) stay separate rows.
  const namesakes = await tx.select().from(cities).where(and(
    sql`lower(btrim(${cities.name})) = lower(btrim(${p.name}))`,
    sql`lower(btrim(coalesce(${cities.state}, ''))) = lower(btrim(${p.state ?? ''}))`,
  )).orderBy(cities.id);
  const same = namesakes.find(c => c.lat == null || c.lng == null || haversineKm({ lat: c.lat, lng: c.lng }, p) <= SAME_PLACE_KM);
  if (same) return toCity(same);

  const insert = async () => {
    const slug = await freeSlug(tx, p.name, p.state, p.osmId);
    await tx.insert(cities).values({
      osmType: p.osmType, osmId: p.osmId, name: p.name.trim(), state: p.state ?? null, slug, lat: p.lat, lng: p.lng,
    }).onConflictDoNothing();
    return (await byOsm())[0];
  };
  // A concurrent writer may take the slug between freeSlug and the insert: retry once with a fresh slug.
  const row = (await insert()) ?? (await insert());
  if (!row) throw new ApiError(409, 'Could not save this city right now. Please try again.');
  return toCity(row);
}

/** Seed and legacy use only: find by name (case-insensitive) or create without OSM identity. */
export async function ensureCityByName(tx: Q, name: string, extra?: { state?: string; lat?: number; lng?: number }): Promise<City> {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) throw new Error('City name is required');
  const find = () => tx.select().from(cities).where(sql`lower(${cities.name}) = lower(${clean})`).orderBy(cities.id).limit(1);
  const [found] = await find();
  if (found) return toCity(found);
  const slug = await freeSlug(tx, clean, extra?.state);
  await tx.insert(cities).values({
    name: clean, slug, state: extra?.state ?? null, lat: extra?.lat ?? null, lng: extra?.lng ?? null,
  }).onConflictDoNothing();
  const [row] = (await find()).length ? await find() : await tx.select().from(cities).where(eq(cities.slug, slug)).limit(1);
  return toCity(row);
}

/**
 * For an admin publishing a host's request: the city the host typed ("Name" or "Name, State"). An existing city of that name (and state, when given) is used;
 * otherwise a plain city is added, without map coordinates, as the legacy and seed cities are. The text comes from the stored request, never from the browser.
 */
export async function cityForRequestText(tx: Q, label: string): Promise<number> {
  const [rawName, rawState] = label.split(',').map(x => x.trim().replace(/\s+/g, ' '));
  if (!rawName) throw new ApiError(400, 'city is required.');
  const title = (v: string) => (v === v.toLowerCase() ? v.replace(/(^|\s)\S/g, c => c.toUpperCase()) : v);
  const name = title(rawName), state = rawState ? title(rawState) : undefined;
  const same = await tx.select().from(cities).where(sql`lower(btrim(${cities.name})) = lower(${name})`).orderBy(cities.id);
  const hit = state ? same.find(c => (c.state ?? '').toLowerCase() === state.toLowerCase()) : same[0];
  if (hit) return hit.id;
  const slug = await freeSlug(tx, name, state);
  const [row] = await tx.insert(cities).values({ name, slug, state: state ?? null }).returning({ id: cities.id });
  return row.id;
}

export async function getCityBySlug(slug: string): Promise<City | undefined> {
  const [r] = await getDb().select().from(cities).where(eq(cities.slug, slug)).limit(1);
  return r ? toCity(r) : undefined;
}

export async function getCityByNameOrSlug(v: string): Promise<City | undefined> {
  const t = v.trim();
  if (!t) return undefined;
  const [r] = await getDb().select().from(cities)
    .where(or(eq(cities.slug, t.toLowerCase()), sql`lower(${cities.name}) = lower(${t})`))
    .orderBy(sql`(${cities.slug} = ${t.toLowerCase()}) desc`, cities.id).limit(1);
  return r ? toCity(r) : undefined;
}

/**
 * Every city row that is the same place as `city`: same name (any case) and the same state. The city field can leave two rows for one place
 * (a legacy row with no OSM id, or two OSM entries for it), and a listing on either must show on the city's page. A row with no state matches
 * its namesakes only when they all agree on one state; two namesakes in different states (Udaipur, Rajasthan and Tripura) stay apart.
 */
export async function sameCityIds(city: City): Promise<number[]> {
  const rows = await getDb().select({ id: cities.id, state: cities.state }).from(cities).where(sql`lower(${cities.name}) = lower(${city.name})`);
  const states = new Set(rows.filter(r => r.state).map(r => r.state!.toLowerCase()));
  const mine = city.state?.toLowerCase();
  const ids = rows.filter(r => (mine ? !r.state || r.state.toLowerCase() === mine : r.state ? states.size <= 1 : true)).map(r => r.id);
  return ids.includes(city.id) ? ids : [city.id, ...ids];
}

/**
 * The city a typed "Name" or "Name, State" stands for, when we already have exactly one such city (names compared without case or extra spaces; the state, when given,
 * must match too). More than one candidate, or none, is undefined: a person then picks.
 */
export async function findCityByLabel(label: string): Promise<City | undefined> {
  const [name, state] = label.split(',').map(x => x.trim().toLowerCase());
  if (!name) return undefined;
  const rows = await getDb().select().from(cities).where(and(
    sql`lower(btrim(${cities.name})) = ${name}`,
    state ? sql`lower(btrim(coalesce(${cities.state}, ''))) = ${state}` : sql`true`,
  )).limit(2);
  return rows.length === 1 ? toCity(rows[0]) : undefined;
}

/** Cities with at least one APPROVED product or workshop, sorted by name. */
export async function listActiveCities(): Promise<City[]> {
  const db = getDb();
  const rows = await db.select().from(cities).where(or(
    exists(db.select({ x: sql`1` }).from(products).where(and(eq(products.cityId, cities.id), eq(products.status, 'APPROVED')))),
    exists(db.select({ x: sql`1` }).from(workshops).where(and(eq(workshops.cityId, cities.id), eq(workshops.status, 'APPROVED'),
      // Only a listing that has not ended (India time) keeps its city active; an open-ended class never ends.
      sql`((${workshops.kind} = 'class' and ${workshops.endsOn} is null) or coalesce(${workshops.endsOn}, (${workshops.startsAt} at time zone 'Asia/Kolkata')::date) >= (now() at time zone 'Asia/Kolkata')::date)`))),
  )).orderBy(cities.name, cities.id);
  return rows.map(toCity);
}

/**
 * A city that has a page: it has at least one APPROVED product or workshop, an ended workshop included. The workshop's own page keeps its link
 * to the city after it ends, and that link must not lead to "not found". `active` is false when everything there has ended.
 */
export async function getCityWithListings(slug: string): Promise<{ city: City; active: boolean } | undefined> {
  const db = getDb();
  const [row] = await db.select().from(cities).where(and(eq(cities.slug, slug), or(
    exists(db.select({ x: sql`1` }).from(products).where(and(eq(products.cityId, cities.id), eq(products.status, 'APPROVED')))),
    exists(db.select({ x: sql`1` }).from(workshops).where(and(eq(workshops.cityId, cities.id), eq(workshops.status, 'APPROVED')))),
  ))).limit(1);
  if (!row) return undefined;
  return { city: toCity(row), active: (await listActiveCities()).some(c => c.id === row.id) };
}

/** A state's page address: the state's name as a slug (maharashtra, tamil-nadu). */
export const stateSlug = (state: string): string => slugify(state);

/** A state that has a page: at least one active city in it (a city with a product or an upcoming workshop). Any other slug has none. */
export async function getStateWithCities(slug: string): Promise<{ name: string; slug: string; cities: City[] } | undefined> {
  const inState = (await listActiveCities()).filter(c => c.state && stateSlug(c.state) === slug);
  return inState.length ? { name: inState[0].state!, slug, cities: inState } : undefined;
}

/** The states that have a page among these active cities, by name. A state named like one of the cities (Delhi in Delhi) is left out: its page would repeat the city's. */
export function statesOf(list: readonly City[]): { name: string; slug: string }[] {
  const cityNames = new Set(list.map(c => c.name.toLowerCase()));
  const seen = new Map<string, string>();
  for (const c of list) if (c.state && !cityNames.has(c.state.toLowerCase()) && !seen.has(stateSlug(c.state))) seen.set(stateSlug(c.state), c.state);
  return [...seen].map(([slug, name]) => ({ slug, name })).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The active cities grouped under their state, for the home page: the states in name order (the same states `statesOf` gives), each with its cities.
 * A city with no state, or in a state named like a city (Chandigarh in Chandigarh), is in `loose`: it has no state page to sit under.
 */
export function groupCitiesByState(list: readonly City[]): { groups: { name: string; slug: string; cities: City[] }[]; loose: City[] } {
  const groups = statesOf(list).map(s => ({ ...s, cities: [] as City[] }));
  const bySlug = new Map(groups.map(g => [g.slug, g]));
  const loose: City[] = [];
  for (const c of list) (c.state && bySlug.get(stateSlug(c.state)) ? bySlug.get(stateSlug(c.state))!.cities : loose).push(c);
  return { groups, loose };
}

/** Every state that has a page, by name. */
export async function listActiveStates(): Promise<{ name: string; slug: string }[]> {
  return statesOf(await listActiveCities());
}

const ACTIVE_TTL_MS = 60_000;
let activeCache: { at: number; rows: City[] } | null = null;
/** The home page's city list, kept in memory for a minute so the page does not wait on this query every visit. Everything else uses the live list. */
export async function listActiveCitiesCached(): Promise<City[]> {
  if (activeCache && Date.now() - activeCache.at < ACTIVE_TTL_MS) return activeCache.rows;
  const rows = await listActiveCities();
  activeCache = { at: Date.now(), rows };
  return rows;
}

export async function nearestActiveCities(
  from: { lat: number; lng: number },
  opts: { limit?: number; maxKm?: number } = {},
): Promise<(City & { km: number })[]> {
  const { limit = 5, maxKm = 300 } = opts;
  const active = await listActiveCities();
  const withKm = active.map(c => ({ ...c, km: c.lat != null && c.lng != null ? haversineKm(from, { lat: c.lat, lng: c.lng }) : -1 }));
  const near = withKm.filter(c => c.km >= 0 && c.km <= maxKm).sort((a, b) => a.km - b.km).slice(0, limit);
  return near.length ? near : withKm.sort((a, b) => (a.km < 0 ? 1 : 0) - (b.km < 0 ? 1 : 0) || a.km - b.km || a.name.localeCompare(b.name));
}

/**
 * The only way a write path turns user input into a city id. A signed `cityRef` (from place search) is verified and
 * upserted and wins over `cityId`; a numeric `cityId` must already exist. Neither => null, or 400 when required.
 */
export async function resolveCityInput(
  q: Q,
  raw: { cityId?: unknown; cityRef?: unknown },
  opts: { required: boolean } = { required: false },
): Promise<number | null> {
  const blank = (v: unknown) => v === undefined || v === null || v === '';
  if (!blank(raw.cityRef)) return (await upsertCity(q, verifyCityRef(raw.cityRef))).id;
  if (!blank(raw.cityId)) {
    const id = raw.cityId;
    if (typeof id !== 'number' || !Number.isInteger(id) || id < 1) throw new ApiError(400, 'Unknown city.');
    const [r] = await q.select({ id: cities.id }).from(cities).where(eq(cities.id, id)).limit(1);
    if (!r) throw new ApiError(400, 'Unknown city.');
    return r.id;
  }
  if (opts.required) throw new ApiError(400, 'city is required.');
  return null;
}
