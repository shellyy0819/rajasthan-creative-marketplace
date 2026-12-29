import fs from 'node:fs';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';

const authMock = vi.hoisted(() => vi.fn());
vi.mock('@/auth', () => ({ auth: authMock }));
const nav = vi.hoisted(() => ({
  redirect: vi.fn((to: string) => { throw new Error('REDIRECT:' + to); }),
  notFound: vi.fn(() => { throw new Error('NOT_FOUND'); }),
}));
vi.mock('next/navigation', () => nav);
const report = vi.hoisted(() => ({ calls: [] as unknown[] }));
vi.mock('@/lib/seller-analytics', async orig => {
  const actual = await orig<typeof import('@/lib/seller-analytics')>();
  return { ...actual, sellerAnalytics: vi.fn((args: Parameters<typeof actual.sellerAnalytics>[0]) => { report.calls.push(args); return actual.sellerAnalytics(args); }) };
});

import AnalysisPage, * as analysisModule from '@/app/dashboard/analysis/page';
import AdminPostsPage from '@/app/dashboard/posts/page';
import { AnalyticsPeriodSelect } from '@/components/AnalyticsPeriodSelect';
import { SellerAnalytics } from '@/components/SellerAnalytics';
import { SellerTabs } from '@/components/SellerTabs';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { createProduct } from '@/lib/admin';
import { resolveAnalyticsTarget, setAnalyticsEnabled } from '@/lib/seller-analytics-access';
import { userRoles, users } from '@/db/schema';
import { ROLE_ID } from '@/db/people';
import type { StaffUser } from '@/lib/authz';
import { admin } from './helpers/actors';
import { getTestDb, giveRole, makeSeller, resetTestDb } from './helpers/testdb';
import { cityRef } from './helpers/cities';

const base = { name: 'Lac Bangle', category: 'Accessories', cityRef: cityRef('Jodhpur'), pricePaise: 12000, description: 'Hand-set.', stock: 3 };
const staff = (email: string, role: 'seller' | 'admin'): StaffUser => ({ email, role });
const as = (email: string | null, role: string) => authMock.mockResolvedValue(email ? { user: { email, role } } : null);
const sp = (o: Record<string, string | string[]> = {}) => ({ searchParams: Promise.resolve(o) });

/** Every element in a (not rendered) React tree. */
function walk(node: unknown, out: React.ReactElement[] = []): React.ReactElement[] {
  if (Array.isArray(node)) node.forEach(n => walk(n, out));
  else if (React.isValidElement(node)) {
    out.push(node);
    walk((node.props as { children?: unknown }).children, out);
  }
  return out;
}
const find = (tree: unknown, type: unknown) => walk(tree).filter(e => e.type === type);
const strings = (n: unknown): string[] => (Array.isArray(n) ? n.flatMap(strings) : typeof n === 'string' || typeof n === 'number' ? [String(n)] : React.isValidElement(n) ? strings((n.props as { children?: unknown }).children) : []);
const text = (tree: unknown) => strings(tree).join('');

let rootId = '';
let live: Awaited<ReturnType<typeof makeSeller>>;
let other: Awaited<ReturnType<typeof makeSeller>>;

beforeEach(async () => {
  authMock.mockReset(); authMock.mockResolvedValue(null);
  report.calls.length = 0;
  nav.redirect.mockClear(); nav.notFound.mockClear();
  process.env.ADMIN_EMAILS = '';
  await resetTestDb();
  rootId = (await giveRole('root@x.co', 'admin')).id;
  live = await makeSeller('live@x.co', 'Live Maker');
  other = await makeSeller('other@x.co', 'Other Maker');
  await createProduct({ ...base, status: 'APPROVED', sellerId: live.id }, admin);
  await createProduct({ ...base, status: 'APPROVED', sellerId: other.id }, admin);
  await setAnalyticsEnabled(live.id, true);
  await setAnalyticsEnabled(other.id, true);
});

describe('resolveAnalyticsTarget', () => {
  it('I27 a seller with access gets their own target, preview false', async () => {
    expect(await resolveAnalyticsTarget(staff('live@x.co', 'seller'), undefined)).toEqual({ sellerId: live.id, preview: false });
  });

  it('I28 a seller without the flag, or with only drafts, gets null', async () => {
    await setAnalyticsEnabled(live.id, false);
    expect(await resolveAnalyticsTarget(staff('live@x.co', 'seller'), undefined)).toBeNull();
    const d = await makeSeller('draft@x.co', 'Draft Maker');
    await createProduct({ ...base, status: 'DRAFT' }, d.actor);
    await setAnalyticsEnabled(d.id, true);
    expect(await resolveAnalyticsTarget(staff('draft@x.co', 'seller'), undefined)).toBeNull();
  });

  it('a user whose seller role was removed but whose flag is still on gets null', async () => {
    const db = await getTestDb();
    await db.delete(userRoles).where(and(eq(userRoles.userId, live.id), eq(userRoles.roleId, ROLE_ID.seller)));
    expect(await resolveAnalyticsTarget(staff('live@x.co', 'seller'), undefined)).toBeNull();
    expect(await resolveAnalyticsTarget(staff('live@x.co', 'seller'), other.id)).toBeNull();
  });

  it('a seller with no user row (never signed in) gets null', async () => {
    expect(await resolveAnalyticsTarget(staff('ghost@x.co', 'seller'), undefined)).toBeNull();
  });

  it('I29 a seller\'s ?seller=<other id> is ignored: still their own id', async () => {
    expect(await resolveAnalyticsTarget(staff('live@x.co', 'seller'), other.id)).toEqual({ sellerId: live.id, preview: false });
    expect(await resolveAnalyticsTarget(staff('live@x.co', 'seller'), 'garbage')).toEqual({ sellerId: live.id, preview: false });
  });

  it('I30 an admin with ?seller=<seller id> gets that seller in preview, even with the flag off or only drafts', async () => {
    await setAnalyticsEnabled(live.id, false);
    expect(await resolveAnalyticsTarget(staff('root@x.co', 'admin'), live.id)).toEqual({ sellerId: live.id, preview: true });
    const d = await makeSeller('draft@x.co', 'Draft Maker');
    await createProduct({ ...base, status: 'DRAFT' }, d.actor);
    expect(await resolveAnalyticsTarget(staff('root@x.co', 'admin'), d.id)).toEqual({ sellerId: d.id, preview: true });
  });

  it('I31 an admin with no, malformed, unknown, non-seller, deleted or repeated ?seller= gets null', async () => {
    const a = staff('root@x.co', 'admin');
    const customer = await giveRole('buyer@x.co', 'customer');
    const gone = await makeSeller('gone@x.co', 'Gone Maker');
    const db = await getTestDb();
    await db.update(users).set({ deletedAt: new Date() }).where(eq(users.id, gone.id));
    for (const v of [undefined, '', 'abc', '1; drop table users', "' or 1=1 --", '00000000-0000-0000-0000-000000000000', customer.id, rootId, gone.id, [live.id], [live.id, other.id], 42, null]) {
      expect(await resolveAnalyticsTarget(a, v)).toBeNull();
    }
  });

  it('an admin who is also a seller, with no ?seller=, sees their own analytics (preview false)', async () => {
    await giveRole('both@x.co', 'seller');
    const { ensureSellerProfile, grantRole } = await import('@/db/people');
    const db = await getTestDb();
    const [u] = await db.select().from(users).where(eq(users.email, 'both@x.co'));
    await ensureSellerProfile(db, u.id, 'Both');
    await grantRole(db, u.id, 'admin');
    await createProduct({ ...base, status: 'APPROVED', sellerId: u.id }, admin);
    await setAnalyticsEnabled(u.id, true);
    expect(await resolveAnalyticsTarget(staff('both@x.co', 'admin'), undefined)).toEqual({ sellerId: u.id, preview: false });
    expect(await resolveAnalyticsTarget(staff('both@x.co', 'admin'), live.id)).toEqual({ sellerId: live.id, preview: true });
  });
});

describe('the analysis page', () => {
  it('I32 signed-out and customer sessions never reach the report', async () => {
    as(null, 'customer');
    await expect(AnalysisPage(sp())).rejects.toThrow(/^REDIRECT:\/$/);
    as('buyer@x.co', 'customer');
    await expect(AnalysisPage(sp({ seller: live.id }))).rejects.toThrow(/^REDIRECT:\/sell$/);
    expect(report.calls).toEqual([]);
  });

  it('I32 a seller who fails the gate gets a 404 and no report query runs', async () => {
    await setAnalyticsEnabled(live.id, false);
    as('live@x.co', 'seller');
    await expect(AnalysisPage(sp())).rejects.toThrow('NOT_FOUND');
    as('root@x.co', 'admin');
    await expect(AnalysisPage(sp({ seller: 'nope' }))).rejects.toThrow('NOT_FOUND');
    await expect(AnalysisPage(sp())).rejects.toThrow('NOT_FOUND');
    expect(report.calls).toEqual([]);
  });

  it('a seller gets the tabs with Analysis current, the select, and their own report, whatever ?seller= says', async () => {
    as('live@x.co', 'seller');
    const tree = await AnalysisPage(sp({ seller: other.id, period: 'week' }));
    expect(report.calls).toEqual([{ sellerId: live.id, period: 'week' }]);
    const tabs = find(tree, SellerTabs);
    expect(tabs).toHaveLength(1);
    expect(tabs[0].props).toMatchObject({ current: 'analysis', analysis: true });
    const row = walk(tree).filter(e => (e.props as { className?: string }).className === 'an-tabrow');
    expect(row).toHaveLength(1);
    expect(find(row[0], SellerTabs)).toHaveLength(1);
    expect(find(row[0], AnalyticsPeriodSelect)).toHaveLength(1);
    const body = find(tree, SellerAnalytics);
    expect(body).toHaveLength(1);
    expect(body[0].props).toMatchObject({ preview: false });
    expect((body[0].props as { data: { sellerId: string } }).data.sellerId).toBe(live.id);
    expect(text(tree)).not.toContain('Viewing');
  });

  it('an admin preview shows no seller tabs, the select, who is viewed and a link back to Users', async () => {
    await setAnalyticsEnabled(live.id, false);
    as('root@x.co', 'admin');
    const tree = await AnalysisPage(sp({ seller: live.id }));
    expect(report.calls).toEqual([{ sellerId: live.id, period: undefined }]);
    expect(find(tree, SellerTabs)).toHaveLength(0);
    const row = walk(tree).filter(e => (e.props as { className?: string }).className === 'an-tabrow');
    expect(row).toHaveLength(1);
    expect(find(row[0], AnalyticsPeriodSelect)).toHaveLength(1);
    expect(find(tree, SellerAnalytics)[0].props).toMatchObject({ preview: true });
    expect(text(tree)).toContain('Live Maker');
    const link = walk(tree).find(e => (e.props as { href?: string }).href === '/dashboard/users');
    expect(link).toBeTruthy();
    // the viewing line sits in the tab row, beside the Compare select (one row from 601px up)
    expect(find(row[0], AnalyticsPeriodSelect)).toHaveLength(1);
    expect(walk(row[0]).some(e => (e.props as { className?: string }).className === 'an-viewing')).toBe(true);
    expect(walk(row[0]).some(e => (e.props as { href?: string }).href === '/dashboard/users')).toBe(true);
  });

  it('breadcrumbs: Home > My analysis for a seller, Home > Dashboard > Users > Analytics for an admin', async () => {
    as('live@x.co', 'seller');
    let items = (find(await AnalysisPage(sp()), Breadcrumbs)[0].props as { items: { name: string; path: string }[] }).items;
    expect(items.map(i => i.name)).toEqual(['Home', 'My analysis']);
    expect(items[1].path).toBe('/dashboard/analysis');
    as('root@x.co', 'admin');
    items = (find(await AnalysisPage(sp({ seller: live.id })), Breadcrumbs)[0].props as { items: { name: string; path: string }[] }).items;
    expect(items.map(i => i.name)).toEqual(['Home', 'Dashboard', 'Users', 'Analytics']);
    expect(items.map(i => i.path).slice(1)).toEqual(['/dashboard', '/dashboard/users', '/dashboard/analysis']);
  });

  it('C5 is dynamic like the other dashboard pages, and the dashboard layout keeps it noindex', () => {
    expect(analysisModule.dynamic).toBe('force-dynamic');
    const layout = fs.readFileSync('src/app/dashboard/layout.tsx', 'utf8');
    expect(layout).toMatch(/robots: \{ index: false, follow: false \}/);
    expect(fs.existsSync('src/app/dashboard/analysis/layout.tsx')).toBe(false);
  });
});

describe('the posts page and the Analysis tab', () => {
  const tabsOf = async (email: string, role: 'seller' | 'admin', params: Record<string, string> = {}) => {
    as(email, role);
    return find(await AdminPostsPage(sp(params)), SellerTabs) as React.ReactElement<{ analysis?: boolean }>[];
  };

  it('I33 an allowed seller gets analysis, on both the products and workshops tabs', async () => {
    for (const p of [{}, { tab: 'workshops' }] as Record<string, string>[]) {
      const t = await tabsOf('live@x.co', 'seller', p);
      expect(t).toHaveLength(1);
      expect(t[0].props.analysis).toBe(true);
    }
  });

  it('I33 a seller with the flag off, drafts only, or the role removed does not', async () => {
    await setAnalyticsEnabled(live.id, false);
    expect((await tabsOf('live@x.co', 'seller'))[0].props.analysis).toBe(false);
    const d = await makeSeller('draft@x.co', 'Draft Maker');
    await createProduct({ ...base, status: 'DRAFT' }, d.actor);
    await setAnalyticsEnabled(d.id, true);
    expect((await tabsOf('draft@x.co', 'seller'))[0].props.analysis).toBe(false);
    const db = await getTestDb();
    await db.delete(userRoles).where(and(eq(userRoles.userId, other.id), eq(userRoles.roleId, ROLE_ID.seller)));
    expect((await tabsOf('other@x.co', 'seller'))[0].props.analysis).toBe(false);
  });

  it('I33 an admin sees no seller tabs at all', async () => {
    expect(await tabsOf('root@x.co', 'admin')).toHaveLength(0);
  });
});
