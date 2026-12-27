import { abs, contactEmail, siteUrl, socialProfileUrls, INSTAGRAM_HANDLE, SITE } from './site';
import { productSlug, workshopSlug } from './catalog';
import { isHandmade } from './handmade';
import type { Product, Workshop } from './types';

const CTX = 'https://schema.org';
// Names Google may match to the brand. Not "Craftify": that is a different business.
// The bare domain is left out: Google can pick an alternate name as the site name, and "craftofy.online" reads as a URL, not a brand.
const ALTERNATE_NAMES = ['Craftofy Online'];

export const serializeJsonLd = (data: unknown) => JSON.stringify(data).replace(/</g, '\\u003c');

export const organizationJsonLd = (description: string = SITE.description) => ({
  '@context': CTX, '@type': 'Organization',
  name: SITE.name, alternateName: ALTERNATE_NAMES, url: siteUrl(), description, email: contactEmail(),
  logo: abs('/icons/icon-512.png'),
  sameAs: [`https://www.instagram.com/${INSTAGRAM_HANDLE}`, ...socialProfileUrls()],
  contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email: contactEmail(), areaServed: 'IN', availableLanguage: ['en'] },
  areaServed: { '@type': 'AdministrativeArea', name: 'India' },
});

export const websiteJsonLd = () => ({
  '@context': CTX, '@type': 'WebSite',
  name: SITE.name, alternateName: ALTERNATE_NAMES, url: siteUrl(), inLanguage: 'en-IN',
  potentialAction: {
    '@type': 'SearchAction',
    target: { '@type': 'EntryPoint', urlTemplate: `${abs('/shop')}?q={search_term_string}` },
    'query-input': 'required name=search_term_string',
  },
});

export function productJsonLd(p: Product) {
  const path = `/products/${productSlug(p)}`;
  // The product's own photos; the generated card is only the picture of last resort (it is a title card, not the product).
  const photos = p.images?.length ? p.images : p.imageUrl ? [p.imageUrl] : [];
  const image = photos.length ? photos : [abs(`${path}/opengraph-image`)];
  // Google only accepts a Product with a price (offers), reviews or ratings. A "price on request" product has none of them and we never invent one,
  // so it is described as a plain page about the item instead of a Product (which would be a critical error in Search Console).
  if (p.pricePaise == null) {
    return {
      '@context': CTX, '@type': 'WebPage',
      name: p.name, description: p.description, url: abs(path), image,
      about: { '@type': 'Thing', name: p.name, description: p.description, image },
      isPartOf: { '@type': 'WebSite', name: SITE.name, url: siteUrl() },
    };
  }
  return {
    '@context': CTX, '@type': 'Product',
    name: p.name, description: p.description, url: abs(path), sku: p.id, category: p.category, image,
    // Only a product that counts as handmade is claimed to be new and made in the maker's (Indian) city; curated and resold items say nothing about either.
    ...(isHandmade(p) ? { countryOfOrigin: 'IN' } : {}),
    brand: { '@type': 'Brand', name: p.seller },
    offers: {
      '@type': 'Offer', url: abs(path), ...(isHandmade(p) ? { itemCondition: 'https://schema.org/NewCondition' } : {}), price: (p.pricePaise / 100).toFixed(2), priceCurrency: 'INR',
      availability: p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      seller: { '@type': 'Organization', name: p.seller },
    },
  };
}

const DAY_IRI: Record<string, string> = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };

export function workshopJsonLd(w: Workshop) {
  const path = `/workshops/${workshopSlug(w)}`;
  const place = { '@type': 'Place', ...(w.venue ? { name: w.venue } : {}), address: { '@type': 'PostalAddress', addressLocality: w.city, ...(w.cityState ? { addressRegion: w.cityState } : {}), addressCountry: 'IN' } };
  // The host's own page, only when it has one (a published listing whose host has an account); never a guessed address.
  const organizer = { '@type': 'Organization', name: w.host, ...(w.hostSlug ? { url: abs(`/artists/${w.hostSlug}`) } : {}) };
  const from = w.listedAt ? { validFrom: w.listedAt } : {}; // optional for Google: when the listing went up on the site
  const virtual = { '@type': 'VirtualLocation', url: abs(path) }; // the join link is never published; the listing page is the place to find the class
  return {
    '@context': CTX, '@type': 'Event',
    name: w.title, description: w.description, url: abs(path),
    image: [...w.images, abs(`${path}/opengraph-image`)], // the host's own photos first
    startDate: `${w.date}T${w.time}:00+05:30`,
    // An empty end date means a one-day event, so the end is the start date (the page says the same). A class with no end date is open-ended, so it states none.
    ...(w.endsOn ? { endDate: w.endsOn } : w.kind !== 'class' ? { endDate: w.date } : {}),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: w.mode === 'online' ? 'https://schema.org/OnlineEventAttendanceMode' : w.mode === 'hybrid' ? 'https://schema.org/MixedEventAttendanceMode' : 'https://schema.org/OfflineEventAttendanceMode',
    location: w.mode === 'online' ? virtual : w.mode === 'hybrid' ? [place, virtual] : place,
    organizer, performer: organizer, // the host runs the session; Google lists both as optional
    ...(w.prices.length ? { offers: w.prices.map(p => ({ '@type': 'Offer', name: p.label, price: (p.amountPaise / 100).toFixed(2), priceCurrency: 'INR', url: abs(path), availability: 'https://schema.org/InStock', ...from })) }
      : w.type === 'FREE' ? { offers: { '@type': 'Offer', price: '0.00', priceCurrency: 'INR', url: abs(path), availability: 'https://schema.org/InStock', ...from } }
      : w.pricePaise > 0 ? { offers: { '@type': 'Offer', price: (w.pricePaise / 100).toFixed(2), priceCurrency: 'INR', url: abs(path), availability: 'https://schema.org/InStock', ...from } } : {}), // the page shows this price, so the markup states it; no price at all means no offer
    ...(w.schedule ? { eventSchedule: {
      '@type': 'Schedule', repeatFrequency: w.schedule.repeat === 'monthly' ? 'P1M' : 'P1W', scheduleTimezone: 'Asia/Kolkata', startTime: w.schedule.time, duration: `PT${w.schedule.durationMin}M`,
      byDay: w.schedule.days.map(d => `https://schema.org/${DAY_IRI[d]}`),
      ...(w.schedule.repeat === 'monthly' && w.schedule.weeks ? { byMonthWeek: w.schedule.weeks.map(x => (x === 'last' ? -1 : x)) } : {}), startDate: w.date, ...(w.endsOn ? { endDate: w.endsOn } : {}),
    } } : {}),
  };
}

export const breadcrumbJsonLd = (items: { name: string; path: string }[]) => ({
  '@context': CTX, '@type': 'BreadcrumbList',
  itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: abs(it.path) })),
});

/** A category page: a list of the products on this page (name and address only; the products carry their own full markup). */
export const categoryJsonLd = (name: string, path: string, products: Product[]) => ({
  '@context': CTX, '@type': 'CollectionPage', name, url: abs(path),
  mainEntity: {
    '@type': 'ItemList',
    itemListElement: products.map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: p.name, url: abs(`/products/${productSlug(p)}`) })),
  },
});

/** A city or state page: a collection of the workshops still on and the products on this page (name and address only; each carries its own full markup). */
export const placeJsonLd = (name: string, path: string, o: { workshops: Workshop[]; products: Product[] }) => ({
  '@context': CTX, '@type': 'CollectionPage', name, url: abs(path),
  mainEntity: {
    '@type': 'ItemList',
    itemListElement: [
      ...o.workshops.map(w => ({ name: w.title, url: abs(`/workshops/${workshopSlug(w)}`) })),
      ...o.products.map(p => ({ name: p.name, url: abs(`/products/${productSlug(p)}`) })),
    ].map((it, i) => ({ '@type': 'ListItem', position: i + 1, ...it })),
  },
});

/** The exhibition page (/fair): a walk-around of makers' stalls. */
export const fairJsonLd = (description: string, about: string = 'Products and creative workshops from independent makers in India') => ({
  '@context': CTX, '@type': 'WebPage',
  name: 'Craftofy Fair', description, url: abs('/fair'), inLanguage: 'en-IN',
  isPartOf: { '@type': 'WebSite', name: SITE.name, url: siteUrl() },
  about,
});
