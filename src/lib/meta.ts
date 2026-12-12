import type { Metadata } from 'next';
import { SITE } from './site';
import { truncate } from './format';

const DEFAULT_OG_ALT = 'Craftofy — products and creative workshops';

export function pageMetadata(o: { title: string; description: string; path: string; noindex?: boolean; image?: string | false }): Metadata {
  const description = truncate(o.description, 160);
  return {
    title: o.title,
    description,
    alternates: { canonical: o.path },
    ...(o.noindex ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      title: o.title, description, url: o.path, siteName: SITE.name,
      locale: SITE.locale, type: 'website',
      // Size/type/alt matter: Meta's scraper (Instagram, Facebook) often skips an og:image it can't size up front.
      ...(o.image === false ? {} : { images: [o.image ?? { url: '/opengraph-image', width: 1200, height: 630, type: 'image/png', alt: DEFAULT_OG_ALT }] }),
    },
    twitter: { card: 'summary_large_image', title: o.title, description },
  };
}
