import { listProducts, readWorkshops, workshopWindow } from './catalog';
import { getCityIfListed, getStateWithCities, sameCityIds, sameCityIdsFor, type City } from './cities';
import { cachedRead } from './workshop-cache';
import type { Product, Workshop } from './types';

/**
 * What a city page and a state page list, read in as few queries as the data allows and kept in Next's data cache (shared by every visitor):
 * the first visit asks the database (a city: its row, the rows that are the same place, its products, its workshops, their prices; a state: its cities,
 * those rows, then the same two lists for all its cities at once), the following visits reuse the answer until a workshop changes, a product or profile
 * is saved (every write clears the data cache) or `workshop-cache` MAX_AGE_SECONDS pass. Which workshops are still on is decided from the clock on every read, not stored.
 */
export type CityPageData = { city: City; products: Product[]; workshops: Workshop[] };
export type StatePageData = { name: string; slug: string; cities: City[]; products: Product[]; workshops: Workshop[] };

/** A city with a page, its products and all its workshops (ended ones too). Undefined when no such city has anything approved. */
export async function loadCityPageData(slug: string): Promise<CityPageData | undefined> {
  const data = await cachedRead(['places', 'city', slug], async (): Promise<(CityPageData & { all: Workshop[] }) | null> => {
    const city = await getCityIfListed(slug);
    if (!city) return null;
    const ids = await sameCityIds(city);
    const [products, all] = await Promise.all([listProducts({ cityIds: ids }), readWorkshops({ cityIds: ids })]);
    return { city, products, workshops: [], all };
  });
  if (!data) return undefined;
  return { city: data.city, products: data.products, workshops: workshopWindow(data.all, { includeEnded: true }) };
}

/** A state with a page (it has an active city), its cities, and what they list: one query for the products, one for the workshops, whatever the number of cities. */
export async function loadStatePageData(slug: string): Promise<StatePageData | undefined> {
  const data = await cachedRead(['places', 'state', slug], async () => {
    const found = await getStateWithCities(slug);
    if (!found) return null;
    const ids = await sameCityIdsFor(found.cities);
    const [products, all] = await Promise.all([listProducts({ cityIds: ids }), readWorkshops({ cityIds: ids })]);
    return { ...found, products, all };
  });
  if (!data) return undefined;
  const workshops = workshopWindow(data.all).sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  return { name: data.name, slug: data.slug, cities: data.cities, products: data.products, workshops };
}
