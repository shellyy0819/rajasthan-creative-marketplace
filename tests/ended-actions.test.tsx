import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('@/components/ReserveButton', () => ({ ReserveButton: () => <button data-reserve>Reserve a spot</button> }));
import { ClassDetail } from '@/components/class/ClassDetail';
import { ClassDetailTaped } from '@/components/class/ClassDetailTaped';
import { CraftDetail } from '@/components/class/CraftDetail';
import { CraftDetailTaped } from '@/components/class/CraftDetailTaped';
import type { Workshop } from '@/lib/types';

const craft = {
  id: 'w7', title: 'Block printing on cotton', type: 'PAID', pricePaise: 120000, kind: 'workshop', mode: 'in_person', topicId: 1, topic: { id: 1, name: 'Block printing', slug: 'block-printing' },
  city: 'Jaipur', cityId: 1, citySlug: 'jaipur', venue: 'Rang Studio, Bani Park', date: '2026-11-22', time: '16:00', endsOn: null, seats: 12, booked: 4, host: 'Rang Studio',
  description: 'Hands-on printing with wooden blocks.', status: 'APPROVED', platform: null, schedule: null, languages: ['Hindi'], level: 'beginner', experience: '12 years', certifications: null,
  freeTrial: false, freeTrialDays: null, whatsapp: '+919989898999', instagram: 'rangstudio', website: null, images: [], prices: [], makes: [], included: [], bring: [], minAge: null,
} as unknown as Workshop;
const online = {
  id: 'w4', title: 'Sunrise Vinyasa', type: 'PAID', pricePaise: 30000, kind: 'class', mode: 'online', topicId: 1, topic: { id: 1, name: 'Yoga', slug: 'yoga' },
  city: null, cityId: null, citySlug: null, venue: null, date: '2026-11-02', time: '06:30', endsOn: '2026-11-10', seats: null, booked: 0, host: 'Anaya Sharma',
  description: 'A calm hour of flow.', status: 'APPROVED', platform: 'Zoom', schedule: { repeat: 'weekly', days: ['mon', 'wed'], time: '06:30', durationMin: 60 },
  languages: ['Hindi'], level: 'beginner', experience: '8 years', certifications: null, freeTrial: false, freeTrialDays: null,
  whatsapp: '+919989898999', instagram: null, website: null, images: [], prices: [{ label: 'Single class', amountPaise: 30000, sessions: 1 }],
} as unknown as Workshop;
const now = new Date('2026-11-18T00:30:00Z');
const share = <button className="share-btn">Share</button>;

const pages: [string, (ended: boolean, withShare?: boolean) => string][] = [
  ['CraftDetail', (e, s = true) => renderToStaticMarkup(<CraftDetail w={craft} ended={e} now={now} share={s ? share : undefined} />)],
  ['ClassDetail', (e, s = true) => renderToStaticMarkup(<ClassDetail w={online} ended={e} now={now} share={s ? share : undefined} />)],
  ['CraftDetailTaped', (e, s = true) => renderToStaticMarkup(<CraftDetailTaped w={craft} ended={e} now={now} share={s ? share : undefined} />)],
  ['ClassDetailTaped', (e, s = true) => renderToStaticMarkup(<ClassDetailTaped w={online} ended={e} now={now} share={s ? share : undefined} />)],
];
const count = (h: string, s: string) => h.split(s).length - 1;

describe.each(pages)('%s', (_name, render) => {
  it('an ended page has "Pre-book the next one" and Share once each', () => {
    const h = render(true);
    expect(count(h, 'Pre-book the next one')).toBeGreaterThanOrEqual(1);
    expect(count(h, '>Pre-book the next one</button>')).toBe(1);
    expect(count(h, 'class="share-slot"')).toBe(1);
    expect(count(h, 'class="ended-actions"')).toBe(1);
  });
  it('an ended page without Share still has the button and no share slot', () => {
    const h = render(true, false);
    expect(count(h, '>Pre-book the next one</button>')).toBe(1);
    expect(h).not.toContain('share-slot');
  });
  it('a page that has not ended has neither the bar nor the button', () => {
    const h = render(false);
    expect(h).not.toContain('ended-actions');
    expect(h).not.toContain('Pre-book');
  });
});
