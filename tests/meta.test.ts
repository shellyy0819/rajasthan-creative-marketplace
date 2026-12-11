import { describe, it, expect } from 'vitest';
import { pageMetadata } from '@/lib/meta';

describe('pageMetadata', () => {
  it('sets canonical, og, twitter, truncates description', () => {
    const m = pageMetadata({ title: 'Shop', description: 'x'.repeat(300), path: '/shop' });
    expect(m.alternates?.canonical).toBe('/shop');
    expect((m.description as string).length).toBeLessThanOrEqual(160);
    expect(m.openGraph).toMatchObject({ title: 'Shop', url: '/shop', type: 'website', locale: 'en_IN' });
    expect(m.twitter).toMatchObject({ card: 'summary_large_image' });
    expect(m.robots).toBeUndefined();
  });
  it('noindex,follow when requested', () => {
    expect(pageMetadata({ title: 'a', description: 'b', path: '/shop', noindex: true }).robots).toEqual({ index: false, follow: true });
  });
});

describe('pageMetadata og image', () => {
  it('defaults to the site OG image so child pages do not lose og:image', () => {
    expect(pageMetadata({ title: 'a', description: 'b', path: '/shop' }).openGraph).toMatchObject({ images: [{ url: '/opengraph-image' }] });
  });
  it('default image carries width, height, type and alt so Instagram/Facebook scrapers render it on first share', () => {
    expect(pageMetadata({ title: 'a', description: 'b', path: '/shop' }).openGraph).toMatchObject({
      images: [{ url: '/opengraph-image', width: 1200, height: 630, type: 'image/png', alt: expect.any(String) }],
    });
  });
  it('image:false omits it (page has its own opengraph-image file)', () => {
    expect((pageMetadata({ title: 'a', description: 'b', path: '/x', image: false }).openGraph as { images?: unknown }).images).toBeUndefined();
  });
});

describe('SITE copy', () => {
  it('the site description no longer names the three launch cities (any Indian city can list)', async () => {
    const { SITE } = await import('@/lib/site');
    expect(SITE.description).not.toMatch(/Udaipur|Jaipur|Jodhpur/);
    expect(SITE.description).toMatch(/India/);
  });
});
