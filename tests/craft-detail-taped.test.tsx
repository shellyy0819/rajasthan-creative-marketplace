import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('@/components/ReserveButton', () => ({ ReserveButton: () => <button data-reserve>Reserve a spot</button> }));
import { CraftDetailTaped } from '@/components/class/CraftDetailTaped';
import type { Workshop } from '@/lib/types';

const base = {
  id: 'w7', title: 'Block printing on cotton', type: 'PAID', pricePaise: 120000, kind: 'workshop', mode: 'in_person', topicId: 1, topic: { id: 1, name: 'Block printing', slug: 'block-printing' },
  city: 'Jaipur', cityId: 1, citySlug: 'jaipur', venue: 'Rang Studio, Bani Park', date: '2026-11-22', time: '16:00', endsOn: null, seats: 12, booked: 4, host: 'Rang Studio',
  description: 'Hands-on printing with wooden blocks.', status: 'APPROVED', platform: null, schedule: null, languages: ['Hindi', 'English'], level: 'beginner', experience: '12 years of block printing', certifications: null,
  freeTrial: false, freeTrialDays: null, whatsapp: '+919989898999', instagram: 'rangstudio', website: 'https://rang.in', images: [], prices: [],
  makes: [{ title: 'A cotton tote bag', text: 'Printed with a border.' }, { title: 'Two swatches', text: '' }], included: ['Blocks and dyes', 'Masala chai'], bring: ['Old clothes'], minAge: 14,
} as unknown as Workshop;
const now = new Date('2026-11-19T06:00:00Z');
const html = (over: Partial<Workshop> = {}, ended = false, share?: React.ReactNode) =>
  renderToStaticMarkup(<CraftDetailTaped w={{ ...base, ...over } as Workshop} ended={ended} now={now} share={share} />);
const withCrumbs = (ended = false) => renderToStaticMarkup(<CraftDetailTaped w={base as Workshop} ended={ended} now={now} crumbs={<nav className="crumbs" aria-label="Breadcrumb" />} />);
describe('breadcrumbs inside the band', () => {
  it('are drawn on the green, after the garland and before the title, and only when the page passes them', () => {
    for (const ended of [false, true]) {
      const h = withCrumbs(ended);
      expect(h.indexOf('ct-deco')).toBeLessThan(h.indexOf('ct-crumbs'));
      expect(h.indexOf('ct-crumbs')).toBeLessThan(h.indexOf('<h1'));
      expect(h.indexOf('ct-crumbs')).toBeGreaterThan(h.indexOf('class="ct-band'));
    }
    expect(html()).not.toContain('ct-crumbs');
  });
});
/** The visible text, without tags (the topic in the eyebrow is wrapped in its squiggle). */
const text = (h: string) => h.replace(/<[^>]+>/g, '');

describe('the taped workshop page', () => {
  it('renders the full listing from the workshop fields', () => {
    const h = html();
    expect(h).toMatch(/^<div class="ct">/);
    expect(h).toContain('<h1 id="ct-h1">Block printing on cotton</h1>');
    for (const s of ['8 of 12 seats left', '₹1,200', 'per person', 'What you will make', 'A cotton tote bag', 'Printed with a border.', 'Included', 'What to bring', 'Masala chai', 'Old clothes', 'Open in Maps', 'Hands-on printing with wooden blocks.']) expect(text(h), s).toContain(s);
    expect(h).toContain('class="ct-squiggle"');
    expect(h).toContain('data-reserve');
    expect(h).toContain('22 Nov 2026, 4:00 pm');
    expect(h).toContain('Starts in 3 days');
    expect(h).toContain('<a href="/cities/jaipur">Jaipur</a>');
    expect(h).toContain('https://www.google.com/maps/search/?api=1&amp;query=Rang%20Studio%2C%20Bani%20Park%2C%20Jaipur');
    expect(h).toContain('aria-label="Workshop at a glance"');
    for (const c of ['ct-glance', 'ct-host', 'ct-for', 'ct-group', 'ct-book', 'ct-band', 'ct-garland', 'ct-tassel', 'ct-frieze']) expect(h, c).toContain(c);
    expect(h).toContain('12 people at most');
    expect(h).toContain('Ages 14 and over');
    expect(h).toContain('About the host');
    expect(h).toContain('No payment is collected on Craftofy.');
    // the reserve button comes before the facts
    expect(h.indexOf('data-reserve')).toBeLessThan(h.indexOf('Workshop at a glance'));
  });

  /** The eyebrow's visible text, or null when the page has none. */
  const eyebrow = (h: string) => { const m = h.match(/<p class="ct-eyebrow">(.*?)<\/p>/); return m ? text(m[1]) : null; };

  it('the eyebrow carries only what the top of the page does not already say: the topic, and the kind when it is not a plain workshop', () => {
    expect(eyebrow(html())).toBe('BLOCK PRINTING'); // not "WORKSHOP": the breadcrumb already says Workshops; not the city: the WHERE tile says it
    expect(html()).toContain('class="ct-squiggle"');
    expect(eyebrow(html({ kind: 'market' } as never))).toBe('FLEA MARKET · BLOCK PRINTING');
    expect(eyebrow(html({ kind: 'meetup' } as never))).toBe('MEETUP · BLOCK PRINTING');
    expect(eyebrow(html({ kind: 'popup' } as never))).toBe('POP-UP · BLOCK PRINTING');
  });

  it('a plain workshop with no topic has no eyebrow at all, and never shows the city there', () => {
    const h = html({ topic: null } as never);
    expect(h).not.toContain('ct-eyebrow');
    expect(h).toContain('<h1 id="ct-h1">Block printing on cotton</h1>');
    expect(eyebrow(html({ kind: 'meetup', topic: null } as never))).toBe('MEETUP');
    for (const x of [html(), html({ kind: 'market' } as never)]) expect(eyebrow(x)).not.toMatch(/JAIPUR/i);
  });

  /** The When and Where facts sit in the green band, under the description, and nowhere else: not repeated in the tiles below. */
  const band = (h: string) => h.slice(h.indexOf('<section class="ct-band'), h.indexOf('</section>'));
  const bento = (h: string) => h.slice(h.indexOf('<section class="ct-bento'));

  it('shows where and when under the description, in the band, the place first', () => {
    const h = html();
    const b = band(h);
    expect(b).toContain('class="ct-glance"');
    expect(b.indexOf('ct-lead')).toBeLessThan(b.indexOf('ct-glance'));
    expect(b.indexOf('ct-glance')).toBeLessThan(b.indexOf('ct-media'));
    expect(b.indexOf('>WHERE<')).toBeLessThan(b.indexOf('>WHEN<'));
    expect(text(b)).toContain('Rang Studio, Bani Park, Jaipur');
    expect(b).toContain('<a href="/cities/jaipur">Jaipur</a>');
    expect(b).toContain('https://www.google.com/maps/search/?api=1&amp;query=Rang%20Studio%2C%20Bani%20Park%2C%20Jaipur');
    expect(b).toContain('Open in Maps');
    expect(b).toContain('<time dateTime="2026-11-22T16:00+05:30">22 Nov 2026, 4:00 pm</time>');
    expect(b).toContain('Starts in 3 days');
  });

  it('says each of them once: the tiles below no longer carry When or Where', () => {
    const h = html();
    const t = bento(h);
    for (const s of ['ct-when', 'ct-where', '>WHEN<', '>WHERE<', 'Open in Maps', 'Jaipur', '22 Nov 2026', 'Starts in']) expect(t, s).not.toContain(s);
    expect(t).not.toContain('data-row1');
    for (const s of ['Jaipur', '22 Nov 2026', 'Open in Maps']) expect(text(h).split(s).length - 1, s).toBe(1); // the visible words (the maps link also holds the city in its address)
    expect(t).toContain('ct-host');
  });

  it('a free listing says Free and no per-person price', () => {
    const h = html({ type: 'FREE', pricePaise: 0 } as never);
    expect(h).toContain('Free');
    expect(h).not.toContain('per person');
  });

  it('without seats there is no seat count, no Reserve and no group tile, and the WhatsApp channel is the main button', () => {
    const h = html({ seats: null } as never);
    expect(h).not.toContain('seats left');
    expect(h).not.toContain('data-reserve');
    expect(h).not.toContain('ct-group');
    expect(h).toMatch(/<a[^>]*class="button cd-btn primary cr-reserve"[^>]*href="https:\/\/wa.me\/919989898999"/);
    expect(h).toContain('Ages 14 and over'); // the age moves to the For tile, so it is not lost
  });

  it('a full workshop says Full and offers no reservation', () => {
    const h = html({ booked: 12 } as never);
    expect(text(h)).toContain('Full');
    expect(h).not.toContain('data-reserve');
  });

  it('shows seat dots up to 24 seats and the bar above that', () => {
    const small = html();
    expect((small.match(/class="ct-seat( |")/g) ?? []).length).toBe(12);
    expect((small.match(/class="ct-seat taken"/g) ?? []).length).toBe(4);
    expect(small).not.toContain('cr-bar');
    const big = html({ seats: 40, booked: 10 } as never);
    expect(big).toContain('cr-bar');
    expect(big).not.toContain('ct-seat');
  });

  it('an ended event has no booking card, says so and keeps Share on its own', () => {
    const h = html({ date: '2026-11-10' }, true, <button data-share>Share</button>);
    expect(h).not.toContain('ct-book');
    expect(h).toContain('This event has ended');
    expect(h).toContain('<a href="/workshops">See upcoming workshops</a>');
    expect(h).toContain('data-share');
    expect(h).not.toContain('data-reserve');
    expect(h).not.toContain('Starts in');
    expect(h).not.toContain('No payment is collected');
  });

  it('an ended event ends its band in scallops with an ENDED stamp; a live one keeps the outlined arches and has no stamp', () => {
    const ended = html({ date: '2026-11-10' }, true);
    expect(ended).toContain('ct-scallop');
    expect(ended).not.toContain('ct-frieze-band');
    expect(ended).toMatch(/<span class="ct-stamp" aria-hidden="true">Ended<\/span>/);
    const live = html();
    expect(live).toContain('ct-frieze-band');
    expect(live).not.toContain('ct-scallop');
    expect(live).not.toContain('ct-stamp');
  });

  it('Share sits behind the main button when the listing is bookable', () => {
    const h = html({}, false, <button data-share>Share</button>);
    const actions = h.slice(h.indexOf('class="ct-actions"'));
    expect(actions.indexOf('data-reserve')).toBeLessThan(actions.indexOf('data-share'));
    expect((h.match(/data-share/g) ?? []).length).toBe(1);
  });

  it('a multi-day event shows its end date', () => {
    expect(html({ endsOn: '2026-11-23' } as never)).toContain('to 23 Nov 2026');
  });

  it('leaves out the sections that have no content', () => {
    const h = html({ makes: [], included: [], bring: [] } as never);
    for (const s of ['What you will make', 'Included', 'What to bring', 'ct-makes', 'ct-lists']) expect(h, s).not.toContain(s);
    const onlyBring = html({ included: [] } as never);
    expect((onlyBring.match(/class="ct-arch-card/g) ?? []).length).toBe(1);
  });

  it('leaves out tiles whose data is missing', () => {
    const h = html({ venue: null, city: null, citySlug: null, level: null, languages: [], minAge: null } as never);
    expect(h).not.toContain('ct-glance-where');
    expect(h).not.toContain('Open in Maps');
    expect(h).not.toContain('ct-for');
    expect(h).toContain('ct-glance-when'); // the date is always known
    expect(html({ citySlug: null } as never)).not.toContain('/cities/');
  });

  it('an ended event keeps its date and place in the band, without the countdown', () => {
    const h = html({}, true);
    expect(band(h)).toContain('ct-glance-where');
    expect(band(h)).toContain('22 Nov 2026');
    expect(h).not.toContain('Starts in');
  });

  it('two makes with the same title both appear', () => {
    const h = html({ makes: [{ title: 'Tote', text: '' }, { title: 'Tote', text: 'b' }] } as never);
    expect((h.match(/<strong>Tote<\/strong>/g) ?? []).length).toBe(2);
  });

  it('with no photos it shows the illustration in a frame and no photo button; with photos, the stack', () => {
    const h = html({ images: [] });
    expect(h).toContain('Illustration of');
    expect(h).not.toMatch(/<button[^>]*class="ct-photo"/);
    const p = html({ images: ['https://img.test/a.jpg', 'https://img.test/b.jpg', 'https://img.test/c.jpg'] });
    expect(p).toContain('class="ct-stack"');
    expect(p).toContain('alt="Block printing on cotton, photo 2 of 3"');
    expect(p).not.toContain('Illustration of');
  });

  it('the host name links to the profile when there is one, with the profile icon and channel icons', () => {
    const h = html({ hostSlug: 'swati-12345678' } as never);
    expect(h).toContain('<a href="/artists/swati-12345678">Rang Studio</a>');
    expect(h).toContain('cd-profile');
    expect(h).toContain('aria-label="Instagram"');
    expect(html()).not.toContain('/artists/');
    expect(html({ whatsapp: null, instagram: null, website: null } as never)).not.toContain('cd-icons');
  });

  it('invents nothing: no pose icons, captions, durations or instructor copy', () => {
    const h = html({ images: ['https://img.test/a.jpg'] });
    for (const s of ['Poses on', 'Paints on', 'instructor', 'One hour', 'figcaption']) expect(h, s).not.toContain(s);
    expect(html()).not.toContain('instructor');
  });
});
