import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SellerTabs } from '@/components/SellerTabs';
import { sellerTab } from '@/lib/new-post-param';

describe('seller dashboard tabs', () => {
  it('?tab=workshops is the workshops tab; anything else is products', () => {
    expect(sellerTab({ tab: 'workshops' })).toBe('workshops');
    expect(sellerTab({})).toBe('products');
    expect(sellerTab({ tab: 'x' })).toBe('products');
    expect(sellerTab({ tab: ['workshops'] })).toBe('products');
  });
  it('shows My Products and My Workshops, with the current one marked', () => {
    const h = renderToStaticMarkup(<SellerTabs current="workshops" />);
    expect(h).toContain('>My Products<');
    expect(h).toContain('>My Workshops<');
    expect(h).toMatch(/<a aria-current="page" href="\/dashboard\/posts\?tab=workshops">My Workshops/);
    expect(h).toMatch(/<a href="\/dashboard\/posts">My Products/);
    expect(renderToStaticMarkup(<SellerTabs current="products" />)).toMatch(/<a aria-current="page" href="\/dashboard\/posts">My Products/);
  });
  it('C4 shows Analysis only when analysis is true, marked current on the analysis page', () => {
    const off = renderToStaticMarkup(<SellerTabs current="products" />);
    expect(off).not.toContain('Analysis');
    expect(renderToStaticMarkup(<SellerTabs current="products" analysis={false} />)).not.toContain('Analysis');
    const on = renderToStaticMarkup(<SellerTabs current="products" analysis />);
    expect(on).toMatch(/<a href="\/dashboard\/analysis">Analysis<\/a>/);
    expect(on).toMatch(/<a aria-current="page" href="\/dashboard\/posts">My Products/);
    expect(on).toMatch(/<a href="\/dashboard\/posts\?tab=workshops">My Workshops/);
    const cur = renderToStaticMarkup(<SellerTabs current="analysis" analysis />);
    expect(cur).toMatch(/<a aria-current="page" href="\/dashboard\/analysis">Analysis<\/a>/);
    expect(cur).not.toContain('aria-current="page" href="/dashboard/posts');
  });
});
