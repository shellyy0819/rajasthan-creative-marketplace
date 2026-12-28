import type { BrowserContext } from '@playwright/test';
import { encode } from 'next-auth/jwt';
import { E2E_ORIGIN, e2eSecret } from './env';

/**
 * A real NextAuth session cookie for `email`, signed with the server's secret. The server's jwt callback re-reads the role from the database on every
 * request, so only identity goes in the token (`uid` ties the session to the account row, as a real sign-in does).
 * On http the cookie is `next-auth.session-token` (on https it would be `__Secure-` prefixed).
 */
export async function signIn(context: BrowserContext, user: { email: string; name: string; id: string }): Promise<void> {
  const token = await encode({
    token: { name: user.name, email: user.email, sub: user.id, uid: user.id },
    secret: e2eSecret(),
    maxAge: 60 * 60,
  });
  await context.addCookies([{ name: 'next-auth.session-token', value: token, url: E2E_ORIGIN, httpOnly: true, sameSite: 'Lax' }]);
}
