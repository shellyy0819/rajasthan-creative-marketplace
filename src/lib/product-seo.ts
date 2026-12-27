import type { Product } from './types';
import { isHandmade, madeByPhrase } from './handmade';
import { money } from './money';
import { SITE } from './site';

/** The longest title search engines usually show whole; the site name the title template adds counts toward it. */
const TITLE_LIMIT = 60;

/**
 * A product page's title and description. The title says where the product is from and that it can be shopped online (the words people search with);
 * "shop online" is dropped when the title would run past what search results show. The description puts who, where and the price first, because it is cut
 * at 160 characters and the maker's own text can be long. Nothing here promises delivery, a checkout or a payment: orders go through the maker.
 */
export function productMeta(p: Product): { title: string; description: string } {
  const base = isHandmade(p) ? `${p.name} — handmade in ${p.city}` : `${p.name} — from ${p.city}`;
  const full = `${base}, shop online`;
  const title = full.length + ` | ${SITE.name}`.length > TITLE_LIMIT ? base : full;
  const description = `${madeByPhrase(p)} ${p.seller} in ${p.city} · ${money(p.pricePaise)}. ${p.description}`;
  return { title, description };
}
