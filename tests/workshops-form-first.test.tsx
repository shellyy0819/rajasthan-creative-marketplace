import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

// The workshop list is made to hang: a page that opens the host form must still come back.
const gate = vi.hoisted(() => ({ hang: true, calls: 0 }));
vi.mock('@/lib/catalog', async orig => ({
  ...(await orig<typeof import('@/lib/catalog')>()),
  listWorkshops: async () => { gate.calls++; await new Promise(() => {}); return []; },
}));
vi.mock('next/link', () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));
vi.mock('@/components/LiveCatalog', () => ({ LiveCatalog: ({ kind }: any) => <div data-live-catalog={kind} /> }));
vi.mock('@/components/HostWorkshopButton', () => ({ HostWorkshopButton: ({ defaultOpen, initialPath }: any) => <button data-host-button data-open={String(!!defaultOpen)} data-initial={String(initialPath)}>Host a workshop</button> }));
vi.mock('@/components/DataVersion', () => ({ DataVersionProvider: ({ children }: any) => <>{children}</> }));
vi.mock('@/lib/data-version', () => ({ getDataVersion: async () => 'v1' }));
vi.mock('@/lib/cities', () => ({ listActiveCities: async () => [] }));
vi.mock('@/lib/workshop-sign', () => ({ getSignText: async () => '' }));
vi.mock('@/lib/topics', () => ({ listActiveTopics: async () => [] }));

import WorkshopsPage, { generateMetadata } from '@/app/workshops/page';
import { WorkshopsListSkeleton } from '@/components/WorkshopsListSkeleton';
import fs from 'node:fs';

const sp = (o: Record<string, string> = {}) => ({ searchParams: Promise.resolve(o) });
const within = <T,>(p: Promise<T>, ms = 1500) => Promise.race([p, new Promise<'timeout'>(r => setTimeout(() => r('timeout'), ms))]);

describe('a link that opens the host form (/workshops?type=in-person) shows the form first', () => {
  it('the page is ready with the form open while the workshops are still loading', async () => {
    const out = await within(WorkshopsPage(sp({ type: 'in-person' })));
    expect(out).not.toBe('timeout');
    const h = renderToStaticMarkup(out as never);
    expect(h).toContain('data-open="true" data-initial="event"');
    expect(h).toContain('Creative workshops in India');
    expect(h).toContain('Loading workshops');            // the list's place, until its data arrives
    expect(h).not.toContain('data-live-catalog');
  });
  it('the same for ?host=1 and ?type=online', async () => {
    for (const q of [{ host: '1' }, { type: 'online' }] as Record<string, string>[]) expect(await within(WorkshopsPage(sp(q)))).not.toBe('timeout');
  });
  it('its metadata does not wait for the workshops either (it is noindex whatever the list holds)', async () => {
    gate.calls = 0;
    const m = await within(generateMetadata(sp({ type: 'in-person' })));
    expect(m).not.toBe('timeout');
    expect((m as any).robots).toEqual({ index: false, follow: true });
    expect(gate.calls).toBe(0);
  });
  it('an ordinary visit still waits for the list, so a crawler gets the workshops in the first response', async () => {
    expect(await within(WorkshopsPage(sp()), 300)).toBe('timeout');
  });
  it('the loading frame and the streamed list share one skeleton', () => {
    expect(renderToStaticMarkup(<WorkshopsListSkeleton />)).toContain('skeleton-workshop');
    expect(fs.readFileSync('src/app/workshops/loading.tsx', 'utf8')).toContain('<WorkshopsListSkeleton />');
    const page = fs.readFileSync('src/app/workshops/page.tsx', 'utf8');
    expect(page).toMatch(/<Suspense fallback=\{<WorkshopsListSkeleton \/>\}>/);
  });
});
