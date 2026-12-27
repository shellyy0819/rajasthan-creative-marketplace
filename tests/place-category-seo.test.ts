import { describe, expect, it } from 'vitest';
import { cityList, placeCategoryMeta } from '@/lib/place-category-seo';
import { productMeta } from '@/lib/product-seo';
import { categoryIntro } from '@/lib/category-pages';
import type { Product } from '@/lib/types';

const handmade = { id: 1, name: 'Handmade', countsAsHandmade: true, showBadge: false };
const curated = { id: 2, name: 'Curated', countsAsHandmade: false, showBadge: true };
const prod = (name: string, sourcing: typeof handmade | undefined = handmade, extra: Partial<Product> = {}) =>
  ({ id: 'p1', name, seller: 'Sample Wax Studio', city: 'Mumbai', category: 'Candles', description: 'A hand-poured soy candle.', pricePaise: 45000, stock: 1, sourcing, ...extra }) as Product;

describe('cityList', () => {
  it('reads as a sentence', () => {
    expect(cityList([])).toBe('');
    expect(cityList(['Mumbai'])).toBe('Mumbai');
    expect(cityList(['Mumbai', 'Jaipur'])).toBe('Mumbai and Jaipur');
    expect(cityList(['Mumbai', 'Jaipur', 'Udaipur'])).toBe('Mumbai, Jaipur and Udaipur');
    expect(cityList(['A', 'B', 'C', 'D'])).toBe('A, B and 2 more cities');
    expect(cityList(['A', 'B', 'C', 'D', 'E'])).toBe('A, B and 3 more cities');
    expect(cityList(['Mumbai', 'Mumbai'])).toBe('Mumbai');
  });
});

describe('placeCategoryMeta', () => {
  it('names the one product and its maker', () => {
    const m = placeCategoryMeta({ place: 'Mumbai', region: 'Maharashtra', category: 'Scented candles & soaps', products: [prod('Lotus Candle')] });
    expect(m.title).toBe('Handmade Scented candles & soaps in Mumbai');
    expect(m.description).toBe('Shop 1 handmade product in Scented candles & soaps from an independent maker in Mumbai, Maharashtra: Lotus Candle by Sample Wax Studio. Contact the maker directly to order.');
  });
  it('names the first product when there are more', () => {
    const m = placeCategoryMeta({ place: 'Mumbai', category: 'Candles', products: [prod('A'), prod('B'), prod('C')] });
    expect(m.description).toBe('Shop 3 handmade products in Candles from independent makers in Mumbai, including A. Contact the maker directly to order.');
  });
  it('claims handmade only when every product counts as handmade', () => {
    const m = placeCategoryMeta({ place: 'Mumbai', category: 'Candles', products: [prod('A'), prod('B', curated)] });
    expect(m.title).toBe('Candles in Mumbai');
    expect(m.description).not.toMatch(/handmade/i);
    expect(placeCategoryMeta({ place: 'Mumbai', category: 'Candles', products: [{ ...prod('A'), sourcing: undefined }] }).title).toBe('Candles in Mumbai');
  });
  it('does not repeat the name when the region is the place itself', () => {
    expect(placeCategoryMeta({ place: 'Delhi', region: 'Delhi', category: 'Candles', products: [prod('A')] }).description).toContain('in Delhi:');
  });
});

describe('productMeta', () => {
  it('puts who, where and the price before the maker\'s own text', () => {
    const m = productMeta(prod('Lotus Candle'));
    expect(m.title).toBe('Lotus Candle — handmade in Mumbai, shop online');
    expect(m.description).toMatch(/^Handmade by Sample Wax Studio in Mumbai · ₹450/);
    expect(m.description.endsWith('A hand-poured soy candle.')).toBe(true);
  });
  it('does not call a curated product handmade', () => {
    const m = productMeta(prod('Lotus Candle', curated));
    expect(m.title).toBe('Lotus Candle — from Mumbai, shop online');
    expect(m.description).toMatch(/^Curated by Sample Wax Studio/);
  });
  it('drops "shop online" when the title would be cut in search results', () => {
    expect(productMeta(prod('A Very Long Hand-Poured Soy Candle Name')).title).toBe('A Very Long Hand-Poured Soy Candle Name — handmade in Mumbai');
  });
});

describe('categoryIntro', () => {
  const entry = (count: number) => ({ name: 'Candles', slug: 'candles', description: '', count });
  it('counts correctly and names the cities', () => {
    expect(categoryIntro(entry(1), 'products', { cities: [{ name: 'Mumbai', slug: 'mumbai', count: 1 }] })).toBe('Shop 1 product in Candles from an independent maker in Mumbai. Contact the maker directly to order.');
    expect(categoryIntro(entry(3), 'handmade products', { cities: [{ name: 'Mumbai', slug: 'mumbai', count: 2 }, { name: 'Jaipur', slug: 'jaipur', count: 1 }] })).toBe('Shop 3 handmade products in Candles from independent makers in Mumbai and Jaipur. Contact the maker directly to order.');
    expect(categoryIntro(entry(2), 'finds')).toBe('Shop 2 finds in Candles from independent makers across India. Contact the maker directly to order.');
    expect(categoryIntro(entry(1), 'finds')).toContain('Shop 1 find in Candles');
  });
  it('prefers the description an admin wrote', () => {
    expect(categoryIntro({ ...entry(1), description: 'Our own words.' }, 'products')).toBe('Our own words.');
  });
});
