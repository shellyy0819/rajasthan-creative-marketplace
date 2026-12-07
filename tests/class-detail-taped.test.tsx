import React from 'react';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ClassDetailTaped } from '@/components/class/ClassDetailTaped';
import type { Workshop } from '@/lib/types';

const base = {
  id: 'w4', title: 'Sunrise Vinyasa', type: 'PAID', pricePaise: 30000, kind: 'class', mode: 'online', topicId: 1, topic: { id: 1, name: 'Yoga', slug: 'yoga' },
  city: null, cityId: null, citySlug: null, venue: null, date: '2026-11-02', time: '06:30', endsOn: '2027-02-28', seats: null, booked: 0, host: 'Anaya Sharma',
  description: 'A calm hour of flow.', status: 'APPROVED', platform: 'Zoom', schedule: { repeat: 'weekly', days: ['mon', 'tue', 'wed', 'thu', 'fri'], time: '06:30', durationMin: 60 },
  languages: ['Hindi', 'English'], level: 'beginner', experience: '8 years teaching', certifications: 'RYT 500', freeTrial: true, freeTrialDays: 2,
  whatsapp: '+919989898999', instagram: 'anaya.yoga', website: null, images: [],
  prices: [{ label: 'Single class', amountPaise: 30000, sessions: 1 }, { label: 'Monthly', amountPaise: 350000, sessions: 24 }],
} as unknown as Workshop;
const now = new Date('2026-11-18T00:30:00Z'); // Wednesday 06:00 in India
const html = (over: Partial<Workshop> = {}, ended = false, o: { hostPhoto?: string; share?: React.ReactNode } = {}) =>
  renderToStaticMarkup(<ClassDetailTaped w={{ ...base, ...over } as Workshop} ended={ended} now={now} hostPhoto={o.hostPhoto} share={o.share} />);
/** The visible text, without tags. */
const text = (h: string) => h.replace(/<[^>]+>/g, '');
const count = (h: string, s: string | RegExp) => (h.match(typeof s === 'string' ? new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g') : s) ?? []).length;
const imgs = ['https://img.test/a.jpg', 'https://img.test/b.jpg', 'https://img.test/c.jpg'];

describe('breadcrumbs inside the band', () => {
  it('are drawn on the green, after the garland and before the title, and only when the page passes them', () => {
    for (const ended of [false, true]) {
      const h = renderToStaticMarkup(<ClassDetailTaped w={base as Workshop} ended={ended} now={now} crumbs={<nav className="crumbs" aria-label="Breadcrumb" />} />);
      expect(h.indexOf('ct-deco')).toBeLessThan(h.indexOf('ct-crumbs'));
      expect(h.indexOf('ct-crumbs')).toBeLessThan(h.indexOf('<h1'));
    }
    expect(html()).not.toContain('ct-crumbs');
  });
});

describe('the taped online class page', () => {
  it('is the taped page with the online modifier, and the in-person root stays exactly "ct"', () => {
    const h = html();
    expect(h).toMatch(/^<div class="ct ct-online">/);
    expect(h).toContain('<h1 id="ct-h1">Sunrise Vinyasa</h1>');
    for (const c of ['ct-band', 'ct-garland', 'ct-tassel', 'ct-frieze', 'ct-book', 'ct-bento', 'ct-when', 'ct-where', 'ct-host']) expect(h, c).toContain(c);
    expect(count(h, 'ct-tassel"')).toBe(3);
  });

  it('the eyebrow says ONLINE CLASS and the topic with its squiggle, never a city', () => {
    const h = html({ city: 'Jaipur' } as never);
    expect(text(h)).toContain('ONLINE CLASS · YOGA');
    expect(h).toContain('class="ct-squiggle"');
    expect(text(h)).not.toContain('YOGA · JAIPUR');
    expect(html({ topic: null } as never)).toContain('<p class="ct-eyebrow">ONLINE CLASS</p>');
    expect(text(html())).toContain('A calm hour of flow.');
  });

  it('a paid class with plans: the card says From the cheapest plan, once, and the plans list every plan', () => {
    const h = html();
    expect(count(h, 'From ₹300')).toBe(1);
    expect(h).toContain('<b>From ₹300</b>');
    expect(text(h)).toContain('Plans');
    for (const s of ['Single class', 'Monthly', '₹3,500', '24 sessions · about ₹146 a class', '1 session']) expect(text(h), s).toContain(s);
    expect(count(h, 'You pay the instructor directly. Craftofy collects no payment.')).toBe(1);
    expect(h.indexOf('ct-book')).toBeLessThan(h.indexOf('Class at a glance'));
  });

  it('a plan that costs nothing says Free, and a cheapest plan of 0 makes the summary Free', () => {
    const h = html({ prices: [{ label: 'Trial week', amountPaise: 0, sessions: 5 }, { label: 'Monthly', amountPaise: 350000, sessions: 24 }] } as never);
    expect(h).toContain('<b>Free</b>');
    expect(text(h)).toContain('Trial week');
  });

  it('a class with no plans shows its price per class, in the card and in a single Per class note', () => {
    const h = html({ prices: [] } as never);
    expect(h).toContain('<b>₹300</b><span>a class</span>');
    expect(h).toContain('<strong>Per class</strong><span class="ct-plan-price">₹300</span>');
    expect(h).not.toContain('From ₹');
  });

  it('a free class says Free in the card, "Every class is free" once, no plans and no pay-the-instructor note', () => {
    const h = html({ type: 'FREE', pricePaise: 0, prices: [], freeTrial: false } as never);
    expect(h).toContain('<b>Free</b>');
    expect(h).toContain('Every class is free. There is nothing to pay.');
    expect(count(h, 'Every class is free.')).toBe(1);
    expect(h).not.toContain('Plans');
    expect(h).not.toContain('You pay the instructor directly');
    expect(h).not.toContain('ct-plan-price');
  });

  it('the free trial is a taped label on the photos, only when the class has one', () => {
    const h = html();
    expect(h).toContain('<span class="ct-trial">2-day free trial</span>');
    expect(h.indexOf('ct-trial')).toBeGreaterThan(h.indexOf('ct-stack'));
    expect(html({ freeTrialDays: null } as never)).toContain('<span class="ct-trial">Free trial</span>');
    expect(html({ freeTrial: false } as never)).not.toContain('ct-trial');
    // a free class has nothing to try first: no label and no trial step, even when the record has the trial flag
    const freeWithTrial = html({ type: 'FREE', pricePaise: 0, prices: [], freeTrial: true } as never);
    expect(freeWithTrial).not.toContain('ct-trial');
    expect(freeWithTrial).not.toContain('Try the free class');
    // an ended class no longer advertises its trial
    expect(html({}, true)).not.toContain('ct-trial');
    expect(html({ freeTrial: false } as never)).not.toContain('Try the free class');
    expect(h).toContain('Try the free class');
  });

  it('with a schedule it shows the next class tile, the length of a class and the upcoming classes as taped notes', () => {
    const h = html();
    expect(h).toContain('NEXT CLASS');
    expect(h).toContain('Today, 6:30 am IST · starts in 30 min');
    expect(h).toContain('>WED<');
    expect(h).toContain('>60 minutes<');
    expect(text(h)).toContain('Upcoming classes');
    expect(count(h, /class="ct-note ct-session/g)).toBe(4);
    expect(h).toContain('ct-session ct-session-first"><span class="ct-tag">Today</span>');
    expect(h).toContain('<strong>Wednesday</strong>');
    expect(h).toContain('6:30 am IST');
    expect(text(h)).toContain('Mon, Tue, Wed, Thu, Fri at 6:30 am, 60 min. Times are India time (IST).');
    expect(h.indexOf('ct-bento')).toBeLessThan(h.indexOf('Upcoming classes'));
    expect(count(html({ endsOn: '2026-11-18' } as never), /class="ct-note ct-session/g)).toBe(1);
  });

  it('without a schedule it shows only the start date: no next class, no length, no upcoming list', () => {
    const h = html({ schedule: null } as never);
    for (const s of ['NEXT CLASS', 'EACH CLASS', 'minutes', 'Upcoming classes', 'ct-when']) expect(h, s).not.toContain(s);
    expect(text(h)).toContain('STARTS2 Nov 2026 to 28 Feb 2027');
  });

  it('STARTS reads as a range, a single date, or From a date, as the current class page does', () => {
    expect(text(html({ endsOn: null } as never))).toContain('From 2 Nov 2026');
    expect(text(html({ endsOn: '2026-11-02' } as never))).toContain('STARTS2 Nov 2026');
    expect(text(html({ endsOn: '2026-11-02' } as never))).not.toContain('2 Nov 2026 to');
  });

  it('an online class says where it is live and that the link is private; a hybrid class shows its venue, city link and Maps', () => {
    const online = html();
    expect(online).toContain('>WHERE<');
    expect(count(online, 'Live on Zoom')).toBe(1);
    expect(online).toContain('The meeting link is sent to you privately.');
    expect(online).not.toContain('maps/search');
    expect(text(html({ platform: null } as never))).toContain('Live on video call');
    const hybrid = html({ mode: 'hybrid', venue: 'Rang Studio, Bani Park', city: 'Jaipur', citySlug: 'jaipur' } as never);
    expect(hybrid).toContain('Rang Studio, Bani Park, <a href="/cities/jaipur">Jaipur</a>');
    expect(hybrid).toContain('https://www.google.com/maps/search/?api=1&amp;query=Rang%20Studio%2C%20Bani%20Park%2C%20Jaipur');
    expect(hybrid).toContain('Also live on Zoom');
    expect(hybrid).not.toContain('ct-s">The meeting link is sent');
    expect(html({ mode: 'hybrid', venue: 'Rang Studio', city: 'Jaipur', citySlug: null } as never)).not.toContain('/cities/');
  });

  it('the instructor tile has the bio and certifications, the name, the profile icon and the channels that are not buttons', () => {
    const h = html({ hostSlug: 'anaya-1' } as never);
    expect(h).toContain('YOUR INSTRUCTOR');
    expect(h).toContain('<a href="/artists/anaya-1">Anaya Sharma</a>');
    expect(h).toContain('About the instructor');
    expect(h).toContain('8 years teaching');
    expect(h).toContain('RYT 500');
    expect(h).toContain('cd-profile');
    // WhatsApp is the main button, so only Instagram is an icon
    const tile = h.slice(h.indexOf('YOUR INSTRUCTOR'), h.indexOf('ct-tile ct-b2 ct-for'));
    expect(count(tile, 'wa.me')).toBe(0);
    expect(count(tile, 'instagram.com')).toBe(1);
    expect(h).toContain('aria-label="Instagram"');
    expect(html()).not.toContain('/artists/');
    expect(html()).not.toContain('cd-profile');
    const noBio = html({ experience: null, certifications: null } as never);
    expect(noBio).not.toContain('About the instructor');
    expect(noBio).not.toContain('Certifications');
  });

  it('the instructor avatar is the seller\'s photo (opens full size) when there is one, else initials hidden from screen readers', () => {
    const photo = html({}, false, { hostPhoto: 'https://img.test/anaya.jpg' });
    expect(photo).toMatch(/class="ct-avatar"><button[^>]*class="photo-open"[^>]*><img src="https:\/\/img\.test\/anaya\.jpg"/);
    expect(photo).toContain('aria-label="View photo of Anaya Sharma"');
    expect(photo).not.toContain('>AS<');
    expect(html()).toMatch(/class="ct-avatar" aria-hidden="true">AS</);
  });

  it('FOR shows the level and the languages, and is left out when there are neither', () => {
    const h = html();
    expect(h).toContain('<span class="ct-label">FOR</span><span class="ct-v">Beginners</span><span class="ct-s">Hindi, English</span>');
    expect(html({ level: null } as never)).toContain('<span class="ct-label">FOR</span><span class="ct-v">Hindi, English</span>');
    expect(html({ level: null, languages: [] } as never)).not.toContain('>FOR<');
  });

  it('the main button is the first channel with a GA-tracked link; Instagram, then the website, when there is no phone', () => {
    const wa = html();
    expect(wa).toMatch(/<a[^>]*class="button cd-btn primary cr-reserve"[^>]*href="https:\/\/wa\.me\/919989898999"[^>]*>[\s\S]*Chat on WhatsApp/);
    expect(wa).toContain('rel="noopener noreferrer"');
    expect(html({ whatsapp: null, publicPhone: '+919989898999' } as never)).toMatch(/class="button cd-btn primary cr-reserve"[^>]*href="tel:\+919989898999"/);
    const web = html({ whatsapp: null, website: 'https://anaya.in' } as never);
    expect(web).toMatch(/class="button cd-btn primary cr-reserve"[^>]*href="https:\/\/[^"]*instagram\.com\/anaya\.yoga[^"]*"/);
    expect(web).toMatch(/<div class="ct-more"><a[^>]*class="button cd-btn"[^>]*href="https:\/\/anaya\.in"/);
    expect(count(web, 'Visit website')).toBe(1);
    expect(count(web, 'Open Insta')).toBe(1);
  });

  it('each contact channel appears once: a button, or an icon, never both', () => {
    for (const over of [{}, { whatsapp: null }, { whatsapp: null, website: 'https://anaya.in' }, { whatsapp: null, publicPhone: '+919989898999', website: 'https://anaya.in' }]) {
      const h = html(over as never);
      for (const host of ['wa.me', 'instagram.com', 'tel:', 'anaya.in']) expect(count(h, host), `${host} in ${JSON.stringify(over)}`).toBeLessThanOrEqual(1);
    }
  });

  it('Share sits behind the main button in the card, once', () => {
    const h = html({}, false, { share: <button data-share>Share</button> });
    const actions = h.slice(h.indexOf('class="ct-actions"'));
    expect(actions.indexOf('Chat on WhatsApp')).toBeLessThan(actions.indexOf('data-share'));
    expect(count(h, 'data-share')).toBe(1);
  });

  it('How to join has the same steps as the current page, the third only with a free trial', () => {
    const h = html();
    for (const s of ['How to join', 'Contact the host', 'Use WhatsApp and pick your start day.', 'Get the Zoom link', 'The meeting link is sent to you privately, never posted here.', 'Try the free class', 'Join, then choose a plan only if you like it.']) expect(text(h), s).toContain(s);
    expect(count(h, 'class="ct-step-n"')).toBe(3);
    expect(count(html({ freeTrial: false } as never), 'class="ct-step-n"')).toBe(2);
    expect(text(html({ whatsapp: null, publicPhone: '+919989898999' } as never))).toContain('Use the phone number and pick');
    expect(text(html({ platform: null } as never))).toContain('Get the meeting link');
  });

  it('an ended class: its notice, scallops and ENDED stamp, no contact card, no steps, no next class, and Share in the band', () => {
    const h = html({ endsOn: '2026-11-10' }, true, { share: <button data-share>Share</button> });
    expect(h).toMatch(/^<div class="ct ct-online">/);
    expect(h).toContain('<p class="ws-ended ct-ended" role="status">This class has ended. <a href="/workshops">See upcoming workshops</a></p>');
    expect(h).toContain('class="ct-band ct-band-end"');
    expect(h).toContain('ct-scallop');
    expect(h).not.toContain('ct-frieze-band');
    expect(h).toMatch(/<span class="ct-stamp" aria-hidden="true">Ended<\/span>/);
    for (const s of ['ct-book', 'Chat on WhatsApp', 'NEXT CLASS', 'How to join', 'Upcoming classes', 'ct-actions', 'ct-nopay']) expect(h, s).not.toContain(s);
    expect(count(h, 'data-share')).toBe(1);
    expect(h.indexOf('data-share')).toBeLessThan(h.indexOf('ct-media'));
    // the plans stay, with the pay-the-instructor line once
    expect(text(h)).toContain('Plans');
    expect(count(h, 'You pay the instructor directly')).toBe(1);
    // every channel is an icon now that there is no button
    expect(h).toContain('aria-label="WhatsApp"');
    expect(h).toContain('aria-label="Instagram"');
    // a live one has the arches and no stamp
    const live = html();
    expect(live).toContain('ct-frieze-band');
    expect(live).not.toContain('ct-scallop');
    expect(live).not.toContain('ct-stamp');
  });

  it('a live class with no contact channel has no card, so its price is a PRICE tile, and Share moves into the band', () => {
    const h = html({ whatsapp: null, instagram: null, website: null, publicPhone: null } as never, false, { share: <button data-share>Share</button> });
    for (const s of ['ct-book', 'ct-actions', 'How to join', 'cr-reserve']) expect(h, s).not.toContain(s);
    expect(h).toContain('<span class="ct-label">PRICE</span><span class="ct-v">From ₹300</span>');
    expect(count(h, 'data-share')).toBe(1);
    expect(h.indexOf('data-share')).toBeLessThan(h.indexOf('ct-media'));
    expect(count(h, 'You pay the instructor directly')).toBe(1);
    const perClass = html({ whatsapp: null, instagram: null, prices: [] } as never);
    expect(perClass).toContain('<span class="ct-label">PRICE</span><span class="ct-v">₹300</span><span class="ct-s">a class</span>');
    expect(html()).not.toContain('>PRICE<');
  });

  it('bento reflows: how many small tiles there are goes in data-row2, and where is alone when there is no next class', () => {
    expect(html()).toContain('data-row1="2" data-row2="3"');
    expect(html({ schedule: null } as never)).toContain('data-row1="1" data-row2="2"');
    expect(html({ schedule: null, level: null, languages: [] } as never)).toContain('data-row2="1"');
    expect(html({ whatsapp: null, instagram: null } as never)).toContain('data-row2="4"');
  });

  it('no photos: the illustration for the topic in the taped frame; one, two and three photos make the stack; a fourth is not shown', () => {
    const none = html();
    expect(none).toContain('<div class="ct-stack" data-count="1">');
    expect(none).toContain('ct-photo ct-photo-art');
    expect(none).toContain('six people practising yoga');
    expect(html({ topic: { id: 2, name: 'Crochet', slug: 'crochet' } } as never)).toContain('crocheting together');
    expect(none).not.toMatch(/<button[^>]*class="ct-photo"/);
    for (const n of [1, 2, 3]) {
      const h = html({ images: imgs.slice(0, n) });
      expect(h).toContain(`class="ct-stack" data-count="${n}"`);
      expect(count(h, /<button[^>]*class="ct-photo"/g)).toBe(n);
      expect(h).toContain(`alt="Sunrise Vinyasa, photo ${n} of ${n}"`);
      expect(h).not.toContain('six people practising');
    }
    expect(html({ images: [...imgs, 'https://img.test/d.jpg'] })).not.toContain('photo 4 of 4"');
    // the trial label stays with the photos too
    expect(html({ images: imgs })).toContain('ct-trial');
  });

  it('private data never reaches the page', () => {
    const h = html({ contactPhone: '+919000000000', contactEmail: 'secret@x.co', joinLink: 'https://zoom.us/j/1' } as never);
    for (const s of ['+919000000000', 'secret@x.co', 'zoom.us/j/1', 'joinLink']) expect(h, s).not.toContain(s);
  });

  it('invents nothing: every sentence comes from the fixture or the fixed class-page copy', () => {
    const h = text(html({ images: imgs.slice(0, 1) }));
    for (const s of ['Poses on', 'Paints on', 'figcaption', 'Lorem', 'Namaste', 'About the class']) expect(h, s).not.toContain(s);
    // a class with no bio, no photo and no trial prints none of that
    const bare = html({ experience: null, certifications: null, freeTrial: false, languages: [], level: null } as never);
    for (const s of ['About the instructor', 'Certifications', 'free trial', 'ct-trial', '>FOR<']) expect(bare, s).not.toContain(s);
  });

  it('each fact is said once: the price summary, Live on, the pay line, the length and the start date', () => {
    const h = html();
    expect(count(h, 'From ₹300')).toBe(1);
    expect(count(h, 'Live on Zoom')).toBe(1);
    expect(count(h, 'You pay the instructor directly')).toBe(1);
    expect(count(h, '60 minutes')).toBe(1);
    expect(count(h, '2 Nov 2026')).toBe(1);
    expect(count(h, 'Chat on WhatsApp')).toBe(1);
  });
});

describe('the taped class page source', () => {
  const tsx = readFileSync('src/components/class/ClassDetailTaped.tsx', 'utf8');
  it('uses the shared decoration and the same photo frame as the in-person page', () => {
    expect(tsx).toContain("from './tapedParts'");
    expect(readFileSync('src/components/class/CraftDetailTaped.tsx', 'utf8')).toContain("from './tapedParts'");
    expect(tsx).toMatch(/<div className="ct-stack" data-count="1">[\s\S]*?className="ct-photo ct-photo-art"/);
  });
  it('every contact link is a WorkshopTrackedLink with a placement, category and content type', () => {
    expect(count(tsx, '<WorkshopTrackedLink')).toBe(2);
    expect(count(tsx, 'category={w.topic?.name} contentType={gaWorkshopType(w)}')).toBe(2);
    expect(count(tsx, 'placement=')).toBe(2);
  });
});
