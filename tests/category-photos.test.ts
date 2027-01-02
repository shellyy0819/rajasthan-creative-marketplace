import { beforeEach, describe, expect, it } from 'vitest';
import { categoryPhotos } from '@/lib/trending';
import { createProduct, updateProduct } from '@/lib/admin';
import { createCategory } from '@/lib/categories';
import { likeProduct, recordEvent } from '@/lib/engagement';
import { productImages, productLikes } from '@/db/schema';
import { getTestDb, makeSeller, resetTestDb } from './helpers/testdb';
import { cityRef } from './helpers/cities';
import { admin } from './helpers/actors';

const NOW = new Date('2026-10-21T12:00:00Z');
const url = (name: string) => `https://img.example.com/${name}.jpg`;
let sellerId: string;

const add = async (name: string, { category = 'Brass Work', photo = true } = {}) => {
  const { id } = await createProduct({ name, category, cityRef: cityRef('Jaipur'), pricePaise: 100, description: 'd', stock: 1, status: 'APPROVED', sellerId }, admin);
  // Rows written directly: createProduct only accepts real uploads. Second photo first, so "first" means position, not insert order.
  if (photo) await (await getTestDb()).insert(productImages).values([{ productId: id, position: 1, url: url(`${name}-2`) }, { productId: id, position: 0, url: url(name) }]);
  return id;
};
const views = async (productId: string, n: number) => { for (let i = 0; i < n; i++) await recordEvent({ productId, type: 'view', actor: `h:${productId}-${i}` }, new Date('2026-10-20T10:00:00Z')); };
const oldLike = async (productId: string, actor: string) => {
  await likeProduct(productId, actor);
  await (await getTestDb()).update(productLikes).set({ createdAt: new Date('2026-09-01T00:00:00Z') });
};
const photos = () => categoryPhotos({ now: NOW });

beforeEach(async () => {
  await resetTestDb({ products: [], workshops: [], orders: [], bookings: [], counters: {} } as never);
  sellerId = (await makeSeller('a@x.co', 'Studio A')).id;
  for (const name of ['Brass Work', 'Glass Art']) await createCategory({ name }, 'a@x.co');
});

describe('categoryPhotos()', () => {
  it('gives each category the first photo of its trending product, even one artist in every category', async () => {
    const hot = await add('hot'); const liked = await add('liked'); await add('newest');
    const glass = await add('glass', { category: 'Glass Art' });
    await views(hot, 3); await views(glass, 3);
    await oldLike(liked, 'v:a');
    expect(await photos()).toEqual({ 'Brass Work': url('hot'), 'Glass Art': url('glass') });
  });
  it('with nothing trending, takes the most liked product of all time', async () => {
    const liked = await add('liked'); await add('newest');
    await oldLike(liked, 'v:a');
    expect(await photos()).toEqual({ 'Brass Work': url('liked') });
  });
  it('with no activity at all, takes the newest product', async () => {
    await add('older'); await add('newest');
    expect(await photos()).toEqual({ 'Brass Work': url('newest') });
  });
  it('skips a trending product that has no photo', async () => {
    const bare = await add('bare', { photo: false }); await add('pictured');
    await views(bare, 5);
    expect(await photos()).toEqual({ 'Brass Work': url('pictured') });
  });
  it('never shows an archived or draft product, however busy it was', async () => {
    const gone = await add('gone'); const draft = await add('draft'); await add('live');
    await views(gone, 5); await views(draft, 4);
    await updateProduct(gone, { status: 'ARCHIVED' }, admin);
    await updateProduct(draft, { status: 'DRAFT' }, admin);
    expect(await photos()).toEqual({ 'Brass Work': url('live') });
  });
  it('leaves out a category where no product has a photo', async () => {
    await add('bare', { photo: false });
    expect(await photos()).toEqual({});
  });
});
