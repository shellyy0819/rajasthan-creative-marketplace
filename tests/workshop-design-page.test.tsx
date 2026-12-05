import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const design = vi.hoisted(() => ({ fn: vi.fn() }));
const cat = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('next/link', () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND'); }, useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/workshop-design-request', () => ({ designForRequest: design.fn }));
vi.mock('@/lib/catalog', () => ({ getWorkshopBySlug: cat.get, workshopSlug: (w: { id: string }) => `slug-${w.id}` }));
vi.mock('@/components/Share', () => ({ Share: async () => null }));
vi.mock('@/components/ReserveButton', () => ({ ReserveButton: () => <button data-reserve>Reserve</button> }));
vi.mock('@/components/TrackWorkshopView', () => ({ TrackWorkshopView: () => null }));
vi.mock('@/lib/workshop-host', () => ({ getWorkshopHostPhoto: async () => null }));

import WorkshopPage from '@/app/workshops/[slug]/page';
import { DesignPreviewBar } from '@/components/DesignPreviewBar';
import type { Workshop } from '@/lib/types';

const base = {
  id: 'w1', title: 'Lac Craft', type: 'PAID', pricePaise: 30000, prices: [], city: 'Jodhpur', venue: 'Studio 9', date: '2099-12-01', time: '16:30', seats: 8, booked: 0,
  host: 'Marwar Lac', description: 'Learn lac craft.', status: 'APPROVED', images: [], makes: [], included: [], bring: [], minAge: null, languages: [], kind: 'workshop', mode: 'in-person',
} as unknown as Workshop;
const cls = { ...base, id: 'w2', title: 'Morning Flow', kind: 'class', mode: 'online', platform: 'Zoom', schedule: { days: ['mon'], time: '07:00', durationMin: 60 } } as unknown as Workshop;
const page = async () => renderToStaticMarkup(await WorkshopPage({ params: Promise.resolve({ slug: 'x' }) }));

beforeEach(() => { design.fn.mockReset(); cat.get.mockReset(); cat.get.mockResolvedValue(base); });

describe('the public workshop page follows the design setting', () => {
  it('current design, not previewing: the current page and no bar', async () => {
    design.fn.mockResolvedValue({ design: 'current', previewing: false });
    const h = await page();
    expect(h).toContain('class="cd cr"');
    expect(h).not.toContain('class="ct"');
    expect(h).not.toContain('design-preview-bar');
  });
  it('taped design, not previewing (the setting is on): the new page and no bar', async () => {
    design.fn.mockResolvedValue({ design: 'taped', previewing: false });
    const h = await page();
    expect(h).toContain('class="ct"');
    expect(h).not.toContain('class="cd cr"');
    expect(h).not.toContain('design-preview-bar');
  });
  it('taped design while an admin previews: the new page and the preview bar above the breadcrumbs', async () => {
    design.fn.mockResolvedValue({ design: 'taped', previewing: true });
    const h = await page();
    expect(h).toContain('class="ct"');
    expect(h).toContain('design-preview-bar');
    expect(h).toContain('You are previewing the new workshop design. Only you can see it.');
    expect(h).toContain('Stop preview');
    expect(h).toContain('href="/dashboard/workshops"');
    expect(h.indexOf('design-preview-bar')).toBeLessThan(h.indexOf('aria-label="Breadcrumb"'));
  });
  it('an online class never gets the new design or the bar, even while previewing', async () => {
    cat.get.mockResolvedValue(cls);
    design.fn.mockResolvedValue({ design: 'taped', previewing: true });
    const h = await page();
    expect(h).toContain('cd-hero');
    expect(h).not.toContain('class="ct"');
    expect(h).not.toContain('design-preview-bar');
  });
});

describe('DesignPreviewBar', () => {
  it('announces its message as a status, not the buttons, and has a Stop preview button and a link to the workshop settings', () => {
    const h = renderToStaticMarkup(<DesignPreviewBar />);
    expect(h).toMatch(/<div class="design-preview-bar">/);
    expect(h).toMatch(/<span role="status" class="design-preview-text">You are previewing the new workshop design/);
    expect(h.match(/role="status"/g)).toHaveLength(1);
    expect(h).toMatch(/<button[^>]*class="button"[^>]*>Stop preview<\/button>/);
    expect(h).toMatch(/<a[^>]*href="\/dashboard\/workshops"[^>]*>Workshop settings<\/a>/);
  });
});
