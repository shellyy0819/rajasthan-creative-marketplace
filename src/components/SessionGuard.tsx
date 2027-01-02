'use client';
import { useCallback, useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { getSession, signOut, useSession } from 'next-auth/react';

const isApiCall = (input: RequestInfo | URL): boolean => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.pathname : input.url;
  const path = url.startsWith('http') ? new URL(url).pathname : url;
  return path.startsWith('/api/') && !path.startsWith('/api/auth');
};

/** True only when the session endpoint answered normally and there is no user (the cookie was cleared or expired, or the session ended in another tab). Any failure is "unknown", not "signed out". */
async function serverSaysSignedOut(): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/session', { cache: 'no-store' });
    if (!res.ok) return false;
    const body = await res.json() as { user?: unknown } | null;
    return !body?.user;
  } catch { return false; }
}

/** Between two session checks triggered by ordinary API calls (a 401 or 403 always checks at once). */
const CHECK_EVERY_MS = 10_000;

/**
 * Ends the browser session as soon as the server says it no longer belongs to anyone: the account was deleted or deactivated,
 * its email was changed, or the session cookie is simply gone (cleared in the browser, expired, ended in another tab). The session cookie is cleared, the page reloads on the home page (same landing as the Logout button)
 * and the menu goes back to "Login here". It checks when the session is read (page load, tab focus), on every page change
 * (the session provider survives client-side navigation, so its copy goes stale), and after /api calls: at once on a 401 or 403,
 * and otherwise at most every ten seconds, so the first action a removed user takes signs them out.
 */
export function SessionGuard() {
  const { data, status } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const wasSignedIn = useRef(false);
  const ending = useRef(false);
  const lastCheck = useRef(0);

  const end = useCallback(() => {
    if (ending.current) return;
    ending.current = true;
    void signOut({ callbackUrl: '/?signedout=1' });
  }, []);

  const check = useCallback(() => {
    if (ending.current) return;
    lastCheck.current = Date.now();
    void getSession().then(async s => {
      if (s?.revoked) return end();
      // No session came back. getSession() answers null both when the cookie is gone and when the lookup itself failed (offline, server error),
      // so ask the session endpoint directly: only a server that answers "nobody is signed in" ends the browser session.
      if (!s?.user && await serverSaysSignedOut()) end();
    }).catch(() => undefined);
  }, [end]);

  useEffect(() => { if (data?.revoked) end(); }, [data, end]);

  // Only people who have a session can be revoked: skip the extra lookups for anonymous visitors.
  const signedIn = !!data?.user;
  useEffect(() => { if (signedIn) check(); }, [pathname, signedIn, check]);

  // The dashboard page on screen was rendered for a signed-in person and stays there when the session ends (logout in another tab, expiry).
  // Ask the server for it again: the dashboard layout then redirects a signed-out visitor to the main page.
  useEffect(() => {
    if (signedIn) { wasSignedIn.current = true; return; }
    if (status === 'unauthenticated' && wasSignedIn.current && pathname.startsWith('/dashboard')) { wasSignedIn.current = false; router.refresh(); }
  }, [signedIn, status, pathname, router]);

  useEffect(() => {
    if (!signedIn) return;
    const realFetch = window.fetch;
    window.fetch = async (input, init) => {
      const res = await realFetch(input, init);
      if (isApiCall(input) && !ending.current) {
        if (res.status === 401 || res.status === 403 || Date.now() - lastCheck.current > CHECK_EVERY_MS) check();
      }
      return res;
    };
    return () => { window.fetch = realFetch; };
  }, [signedIn, check]);

  return null;
}
