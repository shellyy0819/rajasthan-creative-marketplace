import type { Product, Workshop } from './types';
import { isHandmade } from './handmade';
import { isCurrent } from './workshop-listing';

/**
 * Title and description for a place page (a city or a state), written from what the page really lists.
 * A page that lists no products must not promise products, and "handmade" is only claimed when every product shown counts as handmade
 * (the same rule as the heading). Search engines compare the title and description with the page and rewrite or ignore ones that do not match.
 */
export function placeMeta(o: { place: string; region?: string; products: Product[]; workshops: Workshop[] }): { title: string; description: string } {
  const label = o.region && o.region.toLowerCase() !== o.place.toLowerCase() ? `${o.place}, ${o.region}` : o.place;
  const upcoming = o.workshops.filter(w => isCurrent(w));
  const hasP = o.products.length > 0;
  const hasW = o.workshops.length > 0;
  const kind = hasP && o.products.every(isHandmade) ? 'Handmade products' : 'Products';
  const title = hasP && hasW ? `${kind} & workshops in ${label}` : hasW ? `Workshops in ${label}` : `${kind} in ${label}`;

  const noun = kind === 'Products' ? 'product' : 'handmade product';
  const shop = hasP ? `${o.products.length} ${noun}${o.products.length === 1 ? '' : 's'} from independent makers in ${label}; contact them directly to order.` : '';
  const names = upcoming.slice(0, 2).map(w => `"${w.title}"`);
  const classes = hasW
    ? upcoming.length
      ? `${upcoming.length === 1 ? '1 upcoming workshop' : `${upcoming.length} upcoming workshops`} in ${label}${names.length ? `, including ${names.join(' and ')}` : ''}. Reserve a spot with the host; no payment is collected on Craftofy.`
      : `Past creative workshops in ${label} and the hosts who run them.`
    : '';
  const description = [shop, classes].filter(Boolean).join(' ') || `Independent makers and creative workshops in ${label}, India.`;
  return { title, description };
}
