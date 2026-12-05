import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const authMock = vi.hoisted(() => vi.fn());
vi.mock('@/auth', () => ({ auth: authMock }));

import { POST, DELETE } from '@/app/api/admin/workshop-design/preview/route';
import { chooseDesign, type WorkshopDesign } from '@/lib/workshop-design';
import type { AppSession } from '@/lib/authz';

const user = (role: string, extra: object = {}): AppSession => ({ user: { email: `${role}@x.co`, role: role as never, ...extra } });

describe('chooseDesign', () => {
  const cases: [WorkshopDesign, string | undefined, AppSession, WorkshopDesign, boolean][] = [
    ['taped', undefined, null, 'taped', false],
    ['current', undefined, user('admin'), 'current', false],
    ['current', 'taped', user('admin'), 'taped', true],
    ['current', 'taped', user('admin', { active: false }), 'current', false],
    ['current', 'taped', user('seller'), 'current', false],
    ['current', 'taped', user('customer'), 'current', false],
    ['current', 'taped', null, 'current', false],
    ['current', 'yes', user('admin'), 'current', false],
    ['taped', 'taped', user('admin'), 'taped', false],
  ];
  it.each(cases)('live %s, cookie %s, session %j', (live, cookie, session, design, previewing) => {
    expect(chooseDesign(live, cookie, session)).toEqual({ design, previewing });
  });
});

describe('preview route', () => {
  const call = (fn: typeof POST, url = 'https://x/api/admin/workshop-design/preview') => fn(new Request(url, { method: fn === POST ? 'POST' : 'DELETE' }));
  beforeEach(() => { authMock.mockReset(); authMock.mockResolvedValue(null); });

  it.each([['anonymous', null, 401], ['seller', user('seller'), 403], ['customer', user('customer'), 403]] as const)('%s is refused', async (_n, session, status) => {
    authMock.mockResolvedValue(session);
    expect((await call(POST)).status).toBe(status);
    expect((await call(DELETE)).status).toBe(status);
  });

  it('is admin only and sets / clears the cookie', async () => {
    authMock.mockResolvedValue(user('admin'));
    const on = await call(POST);
    expect(on.status).toBe(200);
    const set = on.headers.get('set-cookie') ?? '';
    expect(set).toContain('rr_workshop_design_preview=taped');
    expect(set).toContain('HttpOnly');
    expect(set).toContain('SameSite=lax');
    expect(set).toContain('Secure');
    expect(on.headers.get('cache-control')).toBe('no-store');
    expect((await call(POST, 'http://x/api/admin/workshop-design/preview')).headers.get('set-cookie')).not.toContain('Secure');
    const off = await call(DELETE);
    expect(off.status).toBe(200);
    expect(off.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(off.headers.get('cache-control')).toBe('no-store');
  });
});

describe('preview cookie domain', () => {
  const keys = ['COOKIE_DOMAIN', 'DASHBOARD_URL', 'NEXT_PUBLIC_SITE_URL'] as const;
  const keep = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  const set = (cookieDomain: string | undefined) => {
    process.env.DASHBOARD_URL = 'https://dashboard.example.com'; process.env.NEXT_PUBLIC_SITE_URL = 'https://www.example.com';
    if (cookieDomain === undefined) delete process.env.COOKIE_DOMAIN; else process.env.COOKIE_DOMAIN = cookieDomain;
  };
  const cookies = async () => {
    const url = 'https://dashboard.example.com/api/admin/workshop-design/preview';
    return [(await POST(new Request(url, { method: 'POST' }))).headers.get('set-cookie') ?? '', (await DELETE(new Request(url, { method: 'DELETE' }))).headers.get('set-cookie') ?? ''];
  };
  beforeEach(() => { authMock.mockReset(); authMock.mockResolvedValue(user('admin')); });
  afterEach(() => { for (const k of keys) { const v = keep[k]; if (v === undefined) delete process.env[k]; else process.env[k] = v; } });

  it('without COOKIE_DOMAIN the cookie is host-only, exactly as before', async () => {
    set(undefined);
    const [on, off] = await cookies();
    expect(on).toBe('rr_workshop_design_preview=taped; Path=/; HttpOnly; SameSite=lax; Secure');
    expect(off).toBe('rr_workshop_design_preview=; Path=/; HttpOnly; SameSite=lax; Secure; Max-Age=0');
  });
  it('with a COOKIE_DOMAIN that covers both hosts, setting and clearing carry the Domain', async () => {
    set('.example.com');
    const [on, off] = await cookies();
    expect(on).toContain('; Domain=.example.com');
    expect(off).toContain('; Domain=.example.com');
    expect(off).toContain('Max-Age=0');
  });
  it('with a COOKIE_DOMAIN that does not cover the hosts there is no Domain (same rule as the session cookie)', async () => {
    set('.other.com');
    const [on, off] = await cookies();
    expect(on).not.toContain('Domain=');
    expect(off).not.toContain('Domain=');
  });
});
