// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor } from '@testing-library/react';

const signOut = vi.fn();
const getSession = vi.fn();
let data: unknown = null;
let status = 'authenticated';
const refresh = vi.fn();
let pathname = '/';
vi.mock('next-auth/react', () => ({ useSession: () => ({ data, status }), signOut: (o: unknown) => signOut(o), getSession: () => getSession() }));
vi.mock('next/navigation', () => ({ usePathname: () => pathname, useRouter: () => ({ refresh }) }));

import { SessionGuard } from '@/components/SessionGuard';

const signedIn = { user: { email: 'a@x.co' } };
beforeEach(() => { status = 'authenticated'; refresh.mockReset(); signOut.mockReset(); getSession.mockReset(); getSession.mockResolvedValue(signedIn); pathname = '/'; window.fetch = vi.fn(async () => new Response('{}', { status: 200 })) as never; });

describe('SessionGuard', () => {
  it('signs the browser out once when the session is revoked (email changed or account removed)', () => {
    data = { revoked: true };
    const { rerender } = render(<SessionGuard />);
    rerender(<SessionGuard />);
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalledWith({ callbackUrl: '/?signedout=1' });
  });
  it('on a dashboard page, a session that ends asks the server for the page again so it redirects to the main page', () => {
    pathname = '/dashboard/workshop-requests';
    data = signedIn;
    const { rerender } = render(<SessionGuard />);
    expect(refresh).not.toHaveBeenCalled();
    data = null; status = 'unauthenticated';
    rerender(<SessionGuard />);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
  it('a session that ends on a public page does not refresh it', () => {
    pathname = '/shop';
    data = signedIn;
    const { rerender } = render(<SessionGuard />);
    data = null; status = 'unauthenticated';
    rerender(<SessionGuard />);
    expect(refresh).not.toHaveBeenCalled();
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
  describe('a session whose cookie is gone (cleared in the browser, expired, ended in another tab)', () => {
    const serverSays = (body: unknown, status = 200) => { window.fetch = vi.fn(async (input: RequestInfo | URL) => String(input).startsWith('/api/auth/session') ? new Response(JSON.stringify(body), { status }) : new Response('{}', { status: 401 })) as never; };

    it('signs the browser out on the first /api call that gets a 401, instead of waiting for the next poll', async () => {
      data = signedIn;
      serverSays({});
      render(<SessionGuard />);
      await waitFor(() => expect(getSession).toHaveBeenCalledTimes(1)); // the check on load still finds a session
      getSession.mockResolvedValue(null); // the cookie is gone now
      await fetch('/api/profile'); // 401
      await waitFor(() => expect(signOut).toHaveBeenCalledWith({ callbackUrl: '/?signedout=1' }));
      expect(signOut).toHaveBeenCalledTimes(1);
    });
    it('signs out on a page change too, because the provider keeps a stale copy', async () => {
      data = signedIn;
      serverSays({});
      const { rerender } = render(<SessionGuard />);
      await waitFor(() => expect(getSession).toHaveBeenCalledTimes(1));
      getSession.mockResolvedValue(null);
      pathname = '/dashboard/posts';
      rerender(<SessionGuard />);
      await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
    });
    it('does not sign out when the session lookup only failed (offline, server error): the server has not said the session is gone', async () => {
      data = signedIn;
      serverSays({ message: 'oops' }, 500);
      const { rerender } = render(<SessionGuard />);
      await waitFor(() => expect(getSession).toHaveBeenCalledTimes(1));
      getSession.mockResolvedValue(null);
      pathname = '/shop';
      rerender(<SessionGuard />);
      await waitFor(() => expect(getSession).toHaveBeenCalledTimes(2));
      await new Promise(r => setTimeout(r, 20));
      expect(signOut).not.toHaveBeenCalled();
      window.fetch = vi.fn(async () => { throw new TypeError('Failed to fetch'); }) as never;
      pathname = '/about';
      rerender(<SessionGuard />);
      await waitFor(() => expect(getSession).toHaveBeenCalledTimes(3));
      await new Promise(r => setTimeout(r, 20));
      expect(signOut).not.toHaveBeenCalled();
    });
    it('keeps a session the server still recognises, even when the client read came back empty', async () => {
      data = signedIn;
      serverSays({ user: { email: 'a@x.co' } });
      const { rerender } = render(<SessionGuard />);
      await waitFor(() => expect(getSession).toHaveBeenCalledTimes(1));
      getSession.mockResolvedValue(null);
      pathname = '/shop';
      rerender(<SessionGuard />);
      await waitFor(() => expect(getSession).toHaveBeenCalledTimes(2));
      await new Promise(r => setTimeout(r, 20));
      expect(signOut).not.toHaveBeenCalled();
    });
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
