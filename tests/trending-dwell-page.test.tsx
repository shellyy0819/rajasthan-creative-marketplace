// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

vi.mock('next/link', () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));
const gate = vi.hoisted(() => ({ requireAdminPage: vi.fn(async () => undefined) }));
vi.mock('@/lib/admin-page', () => gate);
import AdminTrendingPage from '@/app/dashboard/trending/page';
import { recordDwell } from '@/lib/dwell';
import { recordEvent } from '@/lib/engagement';
import { resetTestDb } from './helpers/testdb';

beforeEach(async () => { await resetTestDb(); gate.requireAdminPage.mockClear(); });
afterEach(cleanup);

describe('/dashboard/trending time on the product page', () => {
  it('stays admin-only', async () => {
    gate.requireAdminPage.mockRejectedValueOnce(new Error('NOT_FOUND'));
    await expect(AdminTrendingPage()).rejects.toThrow('NOT_FOUND');
  });
  it('shows average time with the visitors and visits behind it, and a dash for a product nobody spent time on', async () => {
    await recordEvent({ productId: 'p1', type: 'view', actor: 'h:a' });
    await recordDwell({ productId: 'p1', page: 'product', actor: 'h:a', seconds: 100 });
    await recordDwell({ productId: 'p1', page: 'product', actor: 'h:b', seconds: 20 });
    render(await AdminTrendingPage());
    expect(screen.getByRole('columnheader', { name: /Time on product page/ })).toBeTruthy();
    const p1 = screen.getAllByText('p1').find(el => el.closest('tr'))!.closest('tr')!;
    expect(p1.textContent).toContain('1m 00s avg');
    expect(p1.textContent).toContain('2 visitors · 2 visits · 2m 00s total');
    const p2 = screen.getAllByText('p2').find(el => el.closest('tr'))!.closest('tr')!;
    expect(p2.textContent).toContain('no visits yet');
  });
});
