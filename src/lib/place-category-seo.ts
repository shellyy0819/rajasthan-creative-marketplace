import type { Product } from './types';
import { isHandmade } from './handmade';

/** "Mumbai", "Mumbai and Jaipur", "Mumbai, Jaipur and Udaipur", or the first two and a count when there are more ("Mumbai, Jaipur and 3 more cities"). */
export function cityList(names: string[]): string {
  const list = [...new Set(names)];
  if (list.length <= 1) return list[0] ?? '';
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  if (list.length === 3) return `${list[0]}, ${list[1]} and ${list[2]}`;
  const more = list.length - 2;
  return `${list[0]}, ${list[1]} and ${more} more ${more === 1 ? 'city' : 'cities'}`;
}

/**
 * Title, description and heading for the page of one category in one city ("Scented candles & soaps in Mumbai"), written from the products it lists.
 * "Handmade" is claimed only when every product shown counts as handmade, the same rule as the place pages; a page with no products has no meta (the page is a 404).
 * The site name is added by the title template, so it is not part of the title here.
 */
export function placeCategoryMeta(o: { place: string; region?: string; category: string; products: Product[] }): { title: string; description: string } {
  const label = o.region && o.region.toLowerCase() !== o.place.toLowerCase() ? `${o.place}, ${o.region}` : o.place;
  const n = o.products.length;
  const handmade = n > 0 && o.products.every(isHandmade);
  const title = `${handmade ? 'Handmade ' : ''}${o.category} in ${o.place}`;
  const noun = `${handmade ? 'handmade ' : ''}product${n === 1 ? '' : 's'}`;
  const first = o.products[0];
  const tail = n === 1
    ? `: ${first.name} by ${first.seller}`
    : n > 1 ? `, including ${first.name}` : '';   // one name only: the description is cut at 160 characters and the closing line matters more
  const description = `Shop ${n} ${noun} in ${o.category} from ${n === 1 ? 'an independent maker' : 'independent makers'} in ${label}${tail}. Contact the maker directly to order.`;
  return { title, description };
}
