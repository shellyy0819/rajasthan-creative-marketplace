import Link from 'next/link';
import { ProductGrid } from './ProductGrid';
import { getHomeChristmasFinds } from '@/lib/christmas-finds';
import { getHomeTrending } from '@/lib/home-cache';
import { getRenderTheme } from '@/lib/themes/render';

/**
 * Home-page row of what people are loving this week. Hidden until something actually trends.
 * While the Christmas theme is on and an admin has picked products (Settings > Christmas Finds), it is "Christmas Finds": exactly those products, in their order.
 */
export async function TrendingSection() {
  const finds = (await getRenderTheme()).preset === 'christmas' ? await getHomeChristmasFinds() : [];
  if (finds.length) {
    return (
      <section className="section" id="trending" aria-labelledby="trending-h">
        <div className="section-heading">
          <div><span className="eyebrow">PICKED FOR CHRISTMAS</span><h2 id="trending-h">Christmas Finds</h2></div>
          <Link className="text-link" href="/trending">Show all →</Link>
        </div>
        <ProductGrid products={finds} />
      </section>
    );
  }
  const items = await getHomeTrending();
  if (!items.length) return null;
  return (
    <section className="section" id="trending" aria-labelledby="trending-h">
      <div className="section-heading">
        <div><span className="eyebrow">LOVED THIS WEEK</span><h2 id="trending-h">Trending now</h2></div>
        <Link className="text-link" href="/trending">Show all →</Link>
      </div>
      <ProductGrid products={items} />
    </section>
  );
}
