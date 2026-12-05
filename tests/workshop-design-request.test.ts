import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ cookies: vi.fn(), auth: vi.fn(), live: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: m.cookies }));
vi.mock('@/auth', () => ({ auth: m.auth }));
vi.mock('@/lib/workshop-design', async orig => ({ ...(await orig<typeof import('@/lib/workshop-design')>()), liveWorkshopDesign: m.live }));

// designForRequest is wrapped in React cache(); load it fresh so each test starts with an empty cache.
const designForRequest = async () => { vi.resetModules(); return (await import('@/lib/workshop-design-request')).designForRequest(); };
const jar = (value?: string) => ({ get: () => (value === undefined ? undefined : { value }) });
const admin = { user: { email: 'a@x.co', role: 'admin' } };

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset();
  m.live.mockResolvedValue('current');
  m.cookies.mockResolvedValue(jar());
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('designForRequest', () => {
  it('no preview cookie and the live setting current: current, not previewing, and the session is never read', async () => {
    expect(await designForRequest()).toEqual({ design: 'current', previewing: false });
    expect(m.auth).not.toHaveBeenCalled();
  });
  it('the preview cookie and an admin session: taped, previewing', async () => {
    m.cookies.mockResolvedValue(jar('taped'));
    m.auth.mockResolvedValue(admin);
    expect(await designForRequest()).toEqual({ design: 'taped', previewing: true });
  });
  it('the preview cookie without an admin session: current', async () => {
    m.cookies.mockResolvedValue(jar('taped'));
    m.auth.mockResolvedValue({ user: { email: 's@x.co', role: 'seller' } });
    expect(await designForRequest()).toEqual({ design: 'current', previewing: false });
  });
  it('reading the session throws: current, not previewing', async () => {
    m.cookies.mockResolvedValue(jar('taped'));
    m.auth.mockRejectedValue(new Error('boom'));
    expect(await designForRequest()).toEqual({ design: 'current', previewing: false });
  });
  it('reading the cookies throws: current, not previewing', async () => {
    m.cookies.mockRejectedValue(new Error('no request'));
    expect(await designForRequest()).toEqual({ design: 'current', previewing: false });
  });
  it('the live setting taped: taped, not previewing, whatever the cookie or session', async () => {
    m.live.mockResolvedValue('taped');
    m.cookies.mockResolvedValue(jar('taped'));
    m.auth.mockResolvedValue(admin);
    expect(await designForRequest()).toEqual({ design: 'taped', previewing: false });
    m.cookies.mockResolvedValue(jar());
    m.auth.mockResolvedValue(null);
    expect(await designForRequest()).toEqual({ design: 'taped', previewing: false });
  });
});
