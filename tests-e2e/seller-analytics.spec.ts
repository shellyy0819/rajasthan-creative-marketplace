import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import {
  addDwell, addEvents, addLike, analyticsFlag, cleanup, closeDb, createProduct, createUser, createWorkshop, dayAgo, leftovers, type E2eUser, type EventSeed,
} from './support/db';
import { signIn } from './support/session';

// Seller analytics, end to end: a real `next dev` on port 3100, the throwaway database rajasthan_e2e, and forged NextAuth session cookies.
// Dates are relative to today (UTC), because the report is: coverage start is the later of the seller's first live listing and the first event the
// site recorded; a period is offered from P days of history and its change from 2P days (src/lib/analytics-coverage.ts).

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "23 Dec 2026", the way the page writes a day. */
const fmt = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

/** One view (or contact) row per listed day, each from its own visitor id: n entries on one day are n visitors that day. */
const rows = (prefix: string, type: string, days: number[]): EventSeed[] => days.map((daysAgo, i) => ({ type, actor: `${prefix}-${type}-${daysAgo}-${i}`, daysAgo }));
const views = (prefix: string, days: number[]) => rows(prefix, 'view', days);

const U = (name: string) => `e2e-${name}@example.test`;
const users: Record<'admin' | 'off' | 'young' | 'mid' | 'other' | 'anchor', E2eUser> = {} as never;

async function open(browser: Browser, user: E2eUser, viewport?: { width: number; height: number }): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext(viewport ? { viewport } : {});
  await signIn(ctx, user);
  return { ctx, page: await ctx.newPage() };
}

const kpi = (page: Page, label: string) => page.locator('.an-kpi').filter({ has: page.locator('.an-lbl', { hasText: new RegExp(`^${label}$`) }) });
/**
 * Waits until the page has finished streaming. While it streams, the DOM holds a hidden copy of each streamed block (React's `S:` segments)
 * next to the visible one until the browser swaps them, and a strict locator would trip over both copies.
 */
const streamed = (page: Page) => expect(page.locator('[id^="S:"]')).toHaveCount(0);

/** Opens an Analysis page and waits for it to be whole. */
async function loadAnalysis(page: Page, url = '/dashboard/analysis'): Promise<void> {
  await page.goto(url);
  await expect(page.locator('.an')).toHaveCount(1);
  await streamed(page);
}

/** The dashboard answers a refused gate with the site's 404 page. The reply itself is a 200: the dashboard streams behind a loading state, so the status line is sent before notFound() runs (every gated dashboard page behaves this way). */
async function expectNotFound(page: Page, url = '/dashboard/analysis'): Promise<void> {
  await page.goto(url);
  await expect(page.locator('body')).toContainText('We couldn’t find that page.');
  await expect(page.locator('.an')).toHaveCount(0);
  await expect(page.locator('.an-compare')).toHaveCount(0);
}

const analysisLink = (page: Page) => page.getByRole('navigation', { name: 'My dashboard' }).getByRole('link', { name: 'Analysis' });

test.beforeAll(async () => {
  await cleanup(); // a crashed earlier run must not leave rows behind
  users.admin = await createUser({ email: U('admin'), name: 'E2E Admin', role: 'admin' });
  users.anchor = await createUser({ email: U('anchor'), name: 'E2E Anchor Maker', role: 'seller' });
  users.off = await createUser({ email: U('off'), name: 'E2E Off Maker', role: 'seller', analytics: false });
  users.young = await createUser({ email: U('young'), name: 'E2E Young Maker', role: 'seller', analytics: true });
  users.mid = await createUser({ email: U('mid'), name: 'E2E Mid Maker', role: 'seller', analytics: true });
  users.other = await createUser({ email: U('other'), name: 'E2E Other Maker', role: 'seller', analytics: true });

  // The site's first recorded event is 50 days ago, so every seller's coverage start is decided by their own first listing.
  await createProduct({ id: 'e2e-anchor-p', sellerId: users.anchor.id, name: 'E2E Anchor Pot', createdDaysAgo: 60 });
  await addEvents('product', 'e2e-anchor-p', views('anchor', [50]));

  // The switch test seller: a live listing from 20 days ago, so the page has something to show once the switch is on.
  await createProduct({ id: 'e2e-off-p', sellerId: users.off.id, name: 'E2E Off Mug', createdDaysAgo: 20 });

  // 20 days of history: Weekly is offered (7) with a change (14); Monthly needs 30.
  const young = users.young;
  await createProduct({ id: 'e2e-young-vase', sellerId: young.id, name: 'E2E Young Vase', createdDaysAgo: 20 });
  await createProduct({ id: 'e2e-young-lamp', sellerId: young.id, name: 'E2E Young Lamp', createdDaysAgo: 20 });
  await createWorkshop({ id: 'e2e-young-class', hostId: young.id, hostName: young.name, title: 'E2E Young Class', createdDaysAgo: 20 });
  // Last 7 days: 12 visitor-days (vase 7, lamp 3, class 2) and 4 contact clicks. The 7 days before: 5 visitor-days and 1 contact click.
  await addEvents('product', 'e2e-young-vase', [
    ...views('vase', [0, 0, 1, 2, 3, 4, 6, 8, 9, 11]),
    ...rows('vase', 'contact_call', [1, 8]), ...rows('vase', 'contact_email', [2]),
  ]);
  await addEvents('product', 'e2e-young-lamp', [...views('lamp', [0, 3, 5, 10]), ...rows('lamp', 'contact_instagram', [0])]);
  await addEvents('workshop', 'e2e-young-class', [...views('class', [2, 4, 12]), ...rows('class', 'contact_whatsapp', [2])]);
  await addLike('e2e-young-vase', 'like-a', 0); await addLike('e2e-young-vase', 'like-b', 2); await addLike('e2e-young-vase', 'like-c', 9); // 2 now, 1 before
  await addDwell('e2e-young-vase', 'dwell-a', 1, 60);

  // 35 days of history: Monthly is offered (30) but its change needs 60.
  await createProduct({ id: 'e2e-mid-bowl', sellerId: users.mid.id, name: 'E2E Mid Bowl', createdDaysAgo: 35 });
  await addEvents('product', 'e2e-mid-bowl', [...views('bowl', [1, 5, 12, 20, 29, 33]), ...rows('bowl', 'contact_call', [10])]); // the day-33 view is outside every 30-day window

  // Another seller with different numbers: last 7 days 9 visitor-days and 5 contact clicks.
  await createProduct({ id: 'e2e-other-hut', sellerId: users.other.id, name: 'E2E Other Clay Hut', createdDaysAgo: 20 });
  await addEvents('product', 'e2e-other-hut', [...views('hut', [0, 1, 1, 2, 3, 3, 4, 5, 6]), ...rows('hut', 'contact_call', [0, 1, 2, 3, 4])]);
});

test.afterAll(async () => {
  await cleanup();
  expect(await leftovers()).toEqual([]);
  await closeDb();
});

// The admin's switch and what the seller sees, in order: the first test starts with the switch off, the next two flip it.
test.describe('the Analytics switch', () => {
  test.describe.configure({ mode: 'serial' });

  test('a seller without access sees no Analysis tab and /dashboard/analysis is a 404', async ({ browser }) => {
    const { ctx, page } = await open(browser, users.off);
    await page.goto('/dashboard/posts');
    await expect(page.getByRole('navigation', { name: 'My dashboard' }).getByRole('link', { name: 'My Products' })).toBeVisible();
    await expect(analysisLink(page)).toHaveCount(0);
    await expectNotFound(page);
    await ctx.close();
  });

  test('admin switches Analytics on for a seller on the Users page; the seller then sees the tab and the page', async ({ browser }) => {
    const admin = await open(browser, users.admin);
    const seller = await open(browser, users.off);
    await seller.page.goto('/dashboard/posts');
    await expect(analysisLink(seller.page)).toHaveCount(0);

    await admin.page.goto('/dashboard/users');
    const toggle = admin.page.getByRole('switch', { name: `Analytics for ${users.off.email}` });
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await expect(admin.page.getByTestId('user-row').filter({ hasText: users.off.email }).getByRole('link', { name: 'View analytics' })).toBeVisible(); // the preview does not wait for the switch
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true'); // shown only after the server accepted it
    await expect(admin.page.getByTestId('user-row').filter({ hasText: users.off.email }).getByRole('link', { name: 'View analytics' })).toHaveAttribute('href', `/dashboard/analysis?seller=${users.off.id}`);
    expect(await analyticsFlag(users.off.id)).toBe(true);

    await seller.page.reload();
    await expect(analysisLink(seller.page)).toBeVisible();
    await analysisLink(seller.page).click();
    await expect(seller.page).toHaveURL(/\/dashboard\/analysis$/);
    await expect(seller.page.locator('.an')).toHaveCount(1);
    await expect(seller.page.locator('.an-compare select')).toBeVisible();
    await expect(seller.page.getByRole('heading', { name: 'Daily trend' })).toBeVisible();
    await admin.ctx.close(); await seller.ctx.close();
  });

  test('admin switches it off; the tab disappears and the page is a 404 again', async ({ browser }) => {
    const admin = await open(browser, users.admin);
    const seller = await open(browser, users.off);
    await loadAnalysis(seller.page);

    await admin.page.goto('/dashboard/users');
    const toggle = admin.page.getByRole('switch', { name: `Analytics for ${users.off.email}` });
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(await analyticsFlag(users.off.id)).toBe(false);

    await seller.page.goto('/dashboard/posts');
    await expect(seller.page.getByRole('navigation', { name: 'My dashboard' }).getByRole('link', { name: 'My Products' })).toBeVisible();
    await expect(analysisLink(seller.page)).toHaveCount(0);
    await expectNotFound(seller.page);
    await admin.ctx.close(); await seller.ctx.close();
  });
});

// Read-only from here on: each test only looks at the seeded sellers.
test.describe('the Analysis page', () => {
  test('seller with the flag and 20 days of history: Weekly is offered with a change, Quarterly and Yearly are not in the Compare list', async ({ browser }) => {
    const { ctx, page } = await open(browser, users.young);
    await loadAnalysis(page);
    // Only Weekly: 20 days is past 7 (offered) and 14 (change) but short of 30, 90 and 365.
    await expect(page.locator('.an-compare select option')).toHaveText(['Weekly: last 7 days']);
    await expect(page.getByRole('option', { name: /Quarterly|Yearly|Monthly/ })).toHaveCount(0);
    await expect(kpi(page, 'Visitors').locator('.an-big')).toHaveText('12');
    await expect(kpi(page, 'Visitors').locator('.an-chg')).toContainText('+140%'); // 12 against 5
    await expect(kpi(page, 'Visitors').locator('.an-chg')).toContainText('vs the 7 days before');
    await expect(kpi(page, 'Contact clicks').locator('.an-big')).toHaveText('4');
    await expect(kpi(page, 'Contact clicks').locator('.an-chg')).toContainText('+300%'); // 4 against 1
    await expect(kpi(page, 'Contact rate').locator('.an-big')).toHaveText('33.3%');
    await expect(kpi(page, 'Likes').locator('.an-big')).toHaveText('2');
    await expect(page.getByText('Comparison from')).toHaveCount(0);
    // The best listing of the last 7 days, and the listing table with its Change column.
    await expect(page.locator('.an-best-name')).toHaveText('E2E Young Vase');
    await expect(page.getByRole('columnheader', { name: 'Change' })).toBeVisible();
    const first = page.locator('.an-table-wrap tbody tr').first();
    await expect(first).toContainText('E2E Young Vase');
    await expect(first).toContainText('1 m 0 s');
    await ctx.close();
  });

  test('choosing Monthly shows totals and "Comparison from <date>" in place of a percentage when history is 35 days', async ({ browser }) => {
    const { ctx, page } = await open(browser, users.mid);
    await loadAnalysis(page);
    await expect(page.locator('.an-compare select option')).toHaveText(['Weekly: last 7 days', 'Monthly: last 30 days']);
    await page.locator('.an-compare select').selectOption({ label: 'Monthly: last 30 days' });
    await expect(page).toHaveURL(/[?&]period=month\b/);
    await expect(page.locator('.an-compare select')).toHaveValue('month');
    await expect(kpi(page, 'Visitors').locator('.an-big')).toHaveText('5'); // the day-33 view is outside the window
    await expect(kpi(page, 'Contact clicks').locator('.an-big')).toHaveText('1');
    await expect(kpi(page, 'Contact rate').locator('.an-big')).toHaveText('20%');
    // The monthly change needs 60 days, so it starts 60 days after the coverage start (35 days ago): 25 days from now.
    const changeFrom = dayAgo(-25);
    await expect(page.locator('.an-compare-from')).toHaveText(`Comparison from ${fmt(changeFrom)}`);
    await expect(page.locator('.an-kpis .an-chg')).toHaveText(['', '', '', '']); // no percentage anywhere
    await expect(page.getByText(/vs the 30 days before/)).toHaveCount(0);
    await expect(page.getByRole('columnheader', { name: 'Change' })).toHaveCount(0);
    await ctx.close();
  });

  test('the trend chart switches between Visitors, Contacts and Likes and its tooltip shows a value on hover', async ({ browser }) => {
    const { ctx, page } = await open(browser, users.young);
    await loadAnalysis(page);
    const plot = page.locator('.an-plot');
    const tip = page.locator('.an-tip');
    const metrics = page.getByRole('group', { name: 'Metric' });
    await expect(metrics.getByRole('button')).toHaveText(['Visitors', 'Contacts', 'Likes']);
    await expect(metrics.getByRole('button', { name: 'Visitors' })).toHaveAttribute('aria-pressed', 'true');

    // The right edge of the plot is today: 3 visitors, 1 contact click and 1 like were seeded for it.
    const hoverToday = async () => {
      const box = (await plot.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2);
    };
    await hoverToday();
    await expect(tip).toContainText(`3 visitors, ${fmt(dayAgo(0)).slice(0, -5)}`);

    await metrics.getByRole('button', { name: 'Contacts' }).click();
    await expect(metrics.getByRole('button', { name: 'Contacts' })).toHaveAttribute('aria-pressed', 'true');
    await expect(metrics.getByRole('button', { name: 'Visitors' })).toHaveAttribute('aria-pressed', 'false');
    await hoverToday();
    await expect(tip).toContainText('1 contact click,');

    await metrics.getByRole('button', { name: 'Likes' }).click();
    await expect(metrics.getByRole('button', { name: 'Likes' })).toHaveAttribute('aria-pressed', 'true');
    await hoverToday();
    await expect(tip).toContainText('1 like,');
    await ctx.close();
  });

  test('seller cannot read another seller\'s numbers via ?seller=; admin preview via "View analytics" shows the worked-out notes and a seller never does', async ({ browser }) => {
    // A seller who adds ?seller=<someone else> still gets their own report (the id comes from the session).
    const seller = await open(browser, users.young);
    await loadAnalysis(seller.page, `/dashboard/analysis?seller=${users.other.id}`);
    await expect(kpi(seller.page, 'Visitors').locator('.an-big')).toHaveText('12'); // young's 12, not other's 9
    await expect(kpi(seller.page, 'Contact clicks').locator('.an-big')).toHaveText('4'); // not other's 5
    await expect(seller.page.locator('.an-table-wrap')).toContainText('E2E Young Vase');
    await expect(seller.page.getByText('E2E Other Clay Hut')).toHaveCount(0);
    await expect(seller.page.getByText('E2E Other Maker')).toHaveCount(0);
    await expect(seller.page.locator('.an-viewing')).toHaveCount(0);
    await expect(seller.page.getByText('How the numbers are worked out')).toHaveCount(0);
    await seller.ctx.close();

    // The admin opens the preview from the Users page.
    const admin = await open(browser, users.admin);
    await admin.page.goto('/dashboard/users');
    const row = admin.page.getByTestId('user-row').filter({ hasText: users.other.email });
    await row.getByRole('link', { name: 'View analytics' }).click();
    await expect(admin.page).toHaveURL(new RegExp(`/dashboard/analysis\\?seller=${users.other.id}$`));
    await expect(admin.page.locator('.an')).toHaveCount(1);
    await expect(admin.page.locator('.an-viewing')).toContainText('Viewing E2E Other Maker');
    await expect(kpi(admin.page, 'Visitors').locator('.an-big')).toHaveText('9');
    await expect(kpi(admin.page, 'Contact clicks').locator('.an-big')).toHaveText('5');
    await expect(admin.page.locator('.an-table-wrap')).toContainText('E2E Other Clay Hut');
    await expect(admin.page.getByText('E2E Young Vase')).toHaveCount(0);
    await expect(admin.page.getByText('How the numbers are worked out')).toBeVisible();
    // The preview keeps ?seller= when the Compare select changes the period.
    await admin.page.locator('.an-compare select').selectOption('week');
    await expect(admin.page).toHaveURL(new RegExp(`seller=${users.other.id}`));
    await expect(admin.page).toHaveURL(/period=week/);
    // On a phone the "Back to Users" link is at least a 36px tap target.
    await admin.page.setViewportSize({ width: 390, height: 844 });
    const back = (await admin.page.getByRole('link', { name: 'Back to Users' }).boundingBox())!;
    expect(back.height).toBeGreaterThanOrEqual(36);
    await admin.ctx.close();
  });

  test('phone width (390px): no horizontal scroll, Compare select reachable under the tabs, tabs scrollable', async ({ browser }) => {
    const { ctx, page } = await open(browser, users.young, { width: 390, height: 844 });
    await loadAnalysis(page);
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(await fits()).toBe(true);

    const nav = page.getByRole('navigation', { name: 'My dashboard' });
    const select = page.locator('.an-compare select');
    await expect(select).toBeVisible();
    const row = (await page.locator('.an-tabrow').boundingBox())!;
    const navBox = (await nav.boundingBox())!;
    const selectBox = (await select.boundingBox())!;
    expect(selectBox.y).toBeGreaterThanOrEqual(navBox.y + navBox.height - 1); // under the tabs, not squeezed beside them
    expect(selectBox.y + selectBox.height).toBeLessThanOrEqual(row.y + row.height + 1); // still inside the tab row
    expect(selectBox.x).toBeGreaterThanOrEqual(0);
    expect(selectBox.x + selectBox.width).toBeLessThanOrEqual(390);

    // Every tab can be reached: scrolled into view, it sits inside the viewport.
    for (const name of ['My Products', 'My Workshops', 'Analysis']) {
      const link = nav.getByRole('link', { name });
      await link.scrollIntoViewIfNeeded();
      await expect(link).toBeVisible();
      const b = (await link.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(390 + 1);
    }
    expect(await fits()).toBe(true);

    // The Compare select still works at this width.
    await select.focus();
    await expect(select).toBeFocused();
    await ctx.close();
  });
});
