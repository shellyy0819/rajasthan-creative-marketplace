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
    expect(h).not.toContain('design-preview-stop');
    expect(h).toContain('aria-label="Breadcrumb"');
  });
  it('taped design, not previewing (the setting is on): the new page and no bar', async () => {
    design.fn.mockResolvedValue({ design: 'taped', previewing: false });
    const h = await page();
    expect(h).toContain('class="ct"');
    expect(h).not.toContain('class="cd cr"');
    expect(h).not.toContain('design-preview-stop');
  });
  it('taped design while an admin previews: the new page and only the small Stop preview button, no note or settings link', async () => {
    design.fn.mockResolvedValue({ design: 'taped', previewing: true });
    const h = await page();
    expect(h).toContain('class="ct"');
    expect(h).toContain('design-preview-stop');
    expect(h).toContain('Stop preview');
    expect(h).not.toContain('You are previewing');
    expect(h).not.toContain('Workshop settings');
    expect(h).not.toContain('aria-label="Breadcrumb"');
    expect(h).not.toContain('href="/dashboard/workshops"');
  });
  it('an online class follows the design too: taped is the taped class page, current is the current one', async () => {
    cat.get.mockResolvedValue(cls);
    design.fn.mockResolvedValue({ design: 'taped', previewing: false });
    const taped = await page();
    expect(taped).toContain('class="ct ct-online"');
    expect(taped).not.toContain('cd-hero');
    expect(taped).not.toContain('class="ct"');
    expect(taped).not.toContain('design-preview-stop');
    expect(taped).toContain('aria-label="Breadcrumb"');
    expect(taped.indexOf('ct-crumbs')).toBeGreaterThan(taped.indexOf('class="ct-band'));
    design.fn.mockResolvedValue({ design: 'current', previewing: false });
    const current = await page();
    expect(current).toContain('cd-hero');
    expect(current).not.toContain('ct-online');
    expect(current).not.toContain('design-preview-stop');
  });
  it('an online class while an admin previews: the taped class page and only the Stop preview button, no breadcrumbs', async () => {
    cat.get.mockResolvedValue(cls);
    design.fn.mockResolvedValue({ design: 'taped', previewing: true });
    const h = await page();
    expect(h).toContain('class="ct ct-online"');
    expect(h).toContain('design-preview-stop');
    expect(h).toContain('Stop preview');
    expect(h).not.toContain('aria-label="Breadcrumb"');
    expect(h).not.toContain('You are previewing');
  });
});

describe('DesignPreviewBar', () => {
  it('is only a Stop preview button: no note, no settings link, nothing announced until it fails', () => {
    const h = renderToStaticMarkup(<DesignPreviewBar />);
    expect(h).toMatch(/<div class="design-preview-stop">/);
    expect(h).toMatch(/<button[^>]*class="button"[^>]*>Stop preview<\/button>/);
    expect(h).not.toContain('<a ');
    expect(h).not.toContain('role="status"');
  });
});
