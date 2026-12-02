// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor } from '@testing-library/react';

const signOut = vi.fn();
const getSession = vi.fn();
let data: unknown = null;
let pathname = '/';
vi.mock('next-auth/react', () => ({ useSession: () => ({ data }), signOut: (o: unknown) => signOut(o), getSession: () => getSession() }));
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

import { SessionGuard } from '@/components/SessionGuard';

const signedIn = { user: { email: 'a@x.co' } };
beforeEach(() => { signOut.mockReset(); getSession.mockReset(); getSession.mockResolvedValue(signedIn); pathname = '/'; window.fetch = vi.fn(async () => new Response('{}', { status: 200 })) as never; });

describe('SessionGuard', () => {
  it('signs the browser out once when the session is revoked (email changed or account removed)', () => {
    data = { revoked: true };
    const { rerender } = render(<SessionGuard />);
    rerender(<SessionGuard />);
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalledWith({ callbackUrl: '/?signedout=1' });
  });
  it('leaves a normal session alone', async () => {
    data = signedIn;
    render(<SessionGuard />);
    await waitFor(() => expect(getSession).toHaveBeenCalled());
    expect(signOut).not.toHaveBeenCalled();
  });
  it('does no lookups for an anonymous visitor', async () => {
    data = null;
    render(<SessionGuard />);
    await fetch('/api/likes');
    expect(getSession).not.toHaveBeenCalled();
  });
  it('a page change re-reads the session, because the provider keeps a stale copy across client-side navigation', async () => {
    data = signedIn;
    const { rerender } = render(<SessionGuard />);
    await waitFor(() => expect(getSession).toHaveBeenCalledTimes(1));
    getSession.mockResolvedValue({ revoked: true });
    pathname = '/signin';
    rerender(<SessionGuard />);
    await waitFor(() => expect(signOut).toHaveBeenCalledWith({ callbackUrl: '/?signedout=1' }));
  });
  it('an /api call checks the session (a 401 at once), and the ones from /api/auth do not', async () => {
    data = signedIn;
    const orig = window.fetch;
    render(<SessionGuard />);
    await waitFor(() => expect(getSession).toHaveBeenCalledTimes(1));
    await fetch('/api/likes'); // inside the ten-second window: no new check
    expect(getSession).toHaveBeenCalledTimes(1);
    (orig as ReturnType<typeof vi.fn>).mockResolvedValueOnce?.(new Response('{}', { status: 401 }));
    getSession.mockResolvedValue({ revoked: true });
    await fetch('/api/profile'); // 401: checked at once
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
  });
});
