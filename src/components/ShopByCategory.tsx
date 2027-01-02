import Link from 'next/link';
import { CategoryIcon } from './CategoryIcon';
import { CategoryLink } from './CategoryLink';
import { ProductImage } from './ProductImage';
import { loadCategoryIndex } from '@/lib/category-cache';
import { getHomeCategoryPhotos } from '@/lib/home-cache';
import '../app/categories/categories.css';

const SHOWN = 10;   // two full rows of five; every category the site has today fits, and "All categories" has the rest

/** Home page block: the busiest categories (those with the most products), each with its top product's photo (or its icon), as links to their pages, and a link to all of them. Nothing when no category has products. */
export async function ShopByCategory() {
  const top = [...(await loadCategoryIndex())].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, SHOWN);
  if (top.length === 0) return null;
  const photos = await getHomeCategoryPhotos();
  return (
    <section className="section" aria-labelledby="shop-by-cat-h">
      <div className="section-heading">
        <div><span className="eyebrow">FIND YOUR CRAFT</span><h2 id="shop-by-cat-h">Shop by category</h2></div>
        <Link className="text-link" href="/categories">All categories →</Link>
      </div>
      <ul className="cat-list cat-list-home">
        {top.map(c => (
          <li key={c.slug}>
            <CategoryLink slug={c.slug} source="home"><span className="cat-card-name">{photos[c.name]
              ? <span className="cat-thumb"><ProductImage src={photos[c.name]} alt="" sizes="44px" fallback={<CategoryIcon name={c.name} />} /></span>
              : <CategoryIcon name={c.name} />}<span>{c.name}</span></span><small aria-label={`${c.count} products`}>{c.count}</small></CategoryLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
