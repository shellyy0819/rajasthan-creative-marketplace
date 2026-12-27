import { describe, it, expect, beforeEach } from 'vitest';
import { serializeJsonLd, productJsonLd, workshopJsonLd, breadcrumbJsonLd, organizationJsonLd, websiteJsonLd } from '@/lib/jsonld';
import type { Product, Workshop } from '@/lib/types';

beforeEach(() => { process.env.NEXT_PUBLIC_SITE_URL = 'https://rr.test'; });

const product: Product = { id: 'p1', name: 'Crochet Lily Bouquet', category: 'Crochet & Textiles', city: 'Udaipur', cityId: 1, citySlug: 'udaipur', pricePaise: 85000, seller: 'Shauk and Stuff', description: 'Handmade.', stock: 8, status: 'APPROVED' };
const workshop: Workshop = { id: 'w1', title: 'Beginner Crochet', type: 'PAID', pricePaise: 49900, city: 'Udaipur', cityId: 1, citySlug: 'udaipur', cityState: 'Rajasthan', venue: 'The Courtyard Café', date: '2026-11-08', time: '11:00', seats: 12, booked: 3, host: 'Shauk and Stuff', description: 'Fun.', status: 'APPROVED', kind: 'workshop', mode: 'in_person', topicId: null, endsOn: null, platform: null, schedule: null, languages: [], level: null, experience: null, certifications: null, freeTrial: false, freeTrialDays: null, makes: [], included: [], bring: [], minAge: null, whatsapp: null, instagram: null, website: null, images: [], prices: [] };

describe('serializeJsonLd', () => {
  it('escapes < so </script> cannot break out', () => {
    const s = serializeJsonLd({ name: '</script><script>alert(1)</script>' });
    expect(s).not.toContain('<');
    expect(JSON.parse(s).name).toBe('</script><script>alert(1)</script>');
  });
});

describe('productJsonLd', () => {
  it('has absolute image + brand and an offer with the price, currency and stock', () => {
    const j = productJsonLd(product) as any;
    expect(j['@type']).toBe('Product');
    expect(j.image[0]).toBe('https://rr.test/products/crochet-lily-bouquet-p1/opengraph-image');
    expect(j.brand).toMatchObject({ '@type': 'Brand', name: 'Shauk and Stuff' });
    expect(j.offers).toMatchObject({ '@type': 'Offer', url: 'https://rr.test/products/crochet-lily-bouquet-p1', price: '850.00', priceCurrency: 'INR', availability: 'https://schema.org/InStock', seller: { '@type': 'Organization', name: 'Shauk and Stuff' } });
  });
  it('marks a product with no stock as out of stock', () => {
    expect((productJsonLd({ ...product, stock: 0 }) as any).offers.availability).toBe('https://schema.org/OutOfStock');
  });
  it('describes a price-on-request product as a plain page, with no Product and no invented offer', () => {
    const j = productJsonLd({ ...product, pricePaise: null }) as any;
    expect(j['@type']).toBe('WebPage');
    expect(j).not.toHaveProperty('offers');
    expect(j.about).toMatchObject({ '@type': 'Thing', name: 'Crochet Lily Bouquet' });
    expect(j.url).toBe('https://rr.test/products/crochet-lily-bouquet-p1');
  });
  it('lists every photo; the generated share image only when there is no photo', () => {
    const og = 'https://rr.test/products/crochet-lily-bouquet-p1/opengraph-image';
    expect((productJsonLd({ ...product, images: ['https://c.example/a.jpg', 'https://c.example/b.jpg'], imageUrl: 'https://c.example/a.jpg' }) as any).image).toEqual(['https://c.example/a.jpg', 'https://c.example/b.jpg']);
    expect((productJsonLd({ ...product, imageUrl: 'https://c.example/only.jpg' }) as any).image).toEqual(['https://c.example/only.jpg']);
    expect((productJsonLd({ ...product, images: undefined, imageUrl: undefined }) as any).image).toEqual([og]);
  });
  it('names the product page itself', () => {
    expect((productJsonLd(product) as any).url).toBe('https://rr.test/products/crochet-lily-bouquet-p1');
  });
  it('says new and made in India only for a product that counts as handmade', () => {
    const handmade = productJsonLd({ ...product, sourcing: { id: 1, name: 'Handmade', countsAsHandmade: true, showBadge: false } }) as any;
    expect(handmade.countryOfOrigin).toBe('IN');
    expect(handmade.offers.itemCondition).toBe('https://schema.org/NewCondition');
    for (const sourcing of [undefined, { id: 2, name: 'Resold', countsAsHandmade: false, showBadge: true }]) {
      const other = productJsonLd({ ...product, sourcing }) as any;
      expect(other).not.toHaveProperty('countryOfOrigin');
      expect(other.offers).not.toHaveProperty('itemCondition');
    }
  });
});

describe('workshopJsonLd', () => {
  it('ends on the start date when the host left the end date empty, and keeps a given end date', () => {
    expect((workshopJsonLd(workshop) as any).endDate).toBe('2026-11-08');
    expect((workshopJsonLd({ ...workshop, endsOn: '2026-11-10' }) as any).endDate).toBe('2026-11-10');
  });
  it('stamps each offer validFrom with when the listing went up, and omits it when unknown', () => {
    const at = '2026-11-01T05:30:00.000Z';
    expect((workshopJsonLd({ ...workshop, listedAt: at }) as any).offers.validFrom).toBe(at);
    expect((workshopJsonLd({ ...workshop, type: 'FREE', pricePaise: 0, listedAt: at }) as any).offers.validFrom).toBe(at);
    const rows = workshopJsonLd({ ...workshop, listedAt: at, prices: [{ label: 'A', amountPaise: 100 } as any, { label: 'B', amountPaise: 200 } as any] }) as any;
    expect(rows.offers.map((o: any) => o.validFrom)).toEqual([at, at]);
    expect((workshopJsonLd(workshop) as any).offers).not.toHaveProperty('validFrom');
  });
  it('states no end for an open-ended class', () => {
    expect(workshopJsonLd({ ...workshop, kind: 'class', endsOn: null }) as any).not.toHaveProperty('endDate');
  });
  it('builds an Event with IST start date, offline mode, and the price the page shows', () => {
    const j = workshopJsonLd(workshop) as any;
    expect(j['@type']).toBe('Event');
    expect(j.startDate).toBe('2026-11-08T11:00:00+05:30');
    expect(j.eventAttendanceMode).toBe('https://schema.org/OfflineEventAttendanceMode');
    expect(j.eventStatus).toBe('https://schema.org/EventScheduled');
    expect(j.location).toMatchObject({ '@type': 'Place', name: 'The Courtyard Café', address: { addressLocality: 'Udaipur', addressRegion: 'Rajasthan', addressCountry: 'IN' } });
    expect(j.offers).toMatchObject({ '@type': 'Offer', price: '499.00', priceCurrency: 'INR', availability: 'https://schema.org/InStock' });
    expect(j).not.toHaveProperty('remainingAttendeeCapacity');
  });
  it('leaves the place name out when the listing has no venue, instead of an empty string', () => {
    const j = workshopJsonLd({ ...workshop, venue: null }) as any;
    expect(j.location).not.toHaveProperty('name');
    expect(j.location.address.addressLocality).toBe('Udaipur');
  });
  it('links the organizer to the host profile and names the host as performer, only when the host has a page', () => {
    const withPage = workshopJsonLd({ ...workshop, hostSlug: 'shauk-and-stuff' }) as any;
    expect(withPage.organizer).toEqual({ '@type': 'Organization', name: 'Shauk and Stuff', url: 'https://rr.test/artists/shauk-and-stuff' });
    expect(withPage.performer).toEqual(withPage.organizer);
    const noPage = workshopJsonLd(workshop) as any;
    expect(noPage.organizer).toEqual({ '@type': 'Organization', name: 'Shauk and Stuff' });
    expect(noPage.organizer).not.toHaveProperty('url');
    expect(noPage.performer).toEqual(noPage.organizer);
  });
  it('offers a free workshop at price 0, uses the shown price when there are no rows, and invents none when there is no price', () => {
    const free = workshopJsonLd({ ...workshop, type: 'FREE', pricePaise: 0 }) as any;
    expect(free.offers).toMatchObject({ '@type': 'Offer', price: '0.00', priceCurrency: 'INR', url: 'https://rr.test/workshops/beginner-crochet-w1', availability: 'https://schema.org/InStock' });
    expect((workshopJsonLd({ ...workshop, type: 'PAID', pricePaise: 99900, prices: [] }) as any).offers).toMatchObject({ price: '999.00', priceCurrency: 'INR' });
    expect(workshopJsonLd({ ...workshop, type: 'PAID', pricePaise: 0, prices: [] }) as any).not.toHaveProperty('offers');
    const rows = workshopJsonLd({ ...workshop, prices: [{ label: 'Per person', amountPaise: 49900 } as any] }) as any;
    expect(rows.offers).toHaveLength(1);
    expect(rows.offers[0]).toMatchObject({ name: 'Per person', price: '499.00' });
  });
  it('omits addressRegion when the city has no state', () => {
    const { cityState: _s, ...noState } = workshop;
    const j = workshopJsonLd(noState) as any;
    expect(j.location.address).not.toHaveProperty('addressRegion');
    expect(j.location.address).toMatchObject({ addressLocality: 'Udaipur', addressCountry: 'IN' });
  });
  it('uses the city state for addressRegion', () => {
    const j = workshopJsonLd({ ...workshop, city: 'Indore', cityState: 'Madhya Pradesh' }) as any;
    expect(j.location.address.addressRegion).toBe('Madhya Pradesh');
  });
});

describe('breadcrumb + org', () => {
  it('breadcrumb positions start at 1 with absolute items', () => {
    const j = breadcrumbJsonLd([{ name: 'Home', path: '/' }, { name: 'Shop', path: '/shop' }]) as any;
    expect(j.itemListElement[1]).toMatchObject({ position: 2, name: 'Shop', item: 'https://rr.test/shop' });
  });
  it('organization has name and url', () => {
    expect(organizationJsonLd()).toMatchObject({ '@type': 'Organization', name: 'Craftofy', url: 'https://rr.test' });
  });
});

describe('productJsonLd imageUrl', () => {
  it('lists the admin-provided image, and not the generated card beside it', () => {
    const j = productJsonLd({ ...product, imageUrl: 'https://cdn.example.com/a.jpg' }) as any;
    expect(j.image).toEqual(['https://cdn.example.com/a.jpg']);
  });
});

describe('organizationJsonLd', () => {
  it('lists the public contact address', () => {
    expect((organizationJsonLd() as any).email).toBe('hello.craftofy@gmail.com');
  });
  it('disambiguates the brand with a logo, Instagram sameAs and a contact point', () => {
    const j = organizationJsonLd() as any;
    expect(j.logo).toBe('https://rr.test/icons/icon-512.png');
    expect(j.sameAs).toEqual(['https://www.instagram.com/craftofy_official']);
    expect(j.contactPoint).toMatchObject({ '@type': 'ContactPoint', email: 'hello.craftofy@gmail.com' });
  });
});

describe('organization sameAs from SOCIAL_PROFILE_URLS', () => {
  const sameAs = () => (organizationJsonLd() as any).sameAs;
  beforeEach(() => { delete process.env.SOCIAL_PROFILE_URLS; });
  it('adds the configured profiles after Instagram', () => {
    process.env.SOCIAL_PROFILE_URLS = 'https://www.facebook.com/craftofy, https://www.linkedin.com/company/craftofy/\nhttps://g.page/craftofy';
    expect(sameAs()).toEqual(['https://www.instagram.com/craftofy_official', 'https://www.facebook.com/craftofy', 'https://www.linkedin.com/company/craftofy/', 'https://g.page/craftofy']);
  });
  it('leaves out anything that is not an https address, and repeats', () => {
    process.env.SOCIAL_PROFILE_URLS = 'facebook.com/craftofy, http://insecure.example/x, javascript:alert(1), https://www.pinterest.com/craftofy/, https://www.pinterest.com/craftofy/';
    expect(sameAs()).toEqual(['https://www.instagram.com/craftofy_official', 'https://www.pinterest.com/craftofy/']);
  });
  it('is just Instagram when nothing is set', () => {
    expect(sameAs()).toEqual(['https://www.instagram.com/craftofy_official']);
  });
});

describe('brand alternate names', () => {
  it('organization and website carry the same alternate names, never Craftify', () => {
    const org = organizationJsonLd() as any;
    const site = websiteJsonLd() as any;
    expect(org.alternateName).toEqual(['Craftofy Online']);
    expect(org.alternateName).not.toContain('craftofy.online'); // a bare domain can be picked as the site name
    expect(site.alternateName).toEqual(org.alternateName);
    expect(JSON.stringify([org, site])).not.toMatch(/craftify/i);
  });
});
