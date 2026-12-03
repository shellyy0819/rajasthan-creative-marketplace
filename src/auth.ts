import { cache } from 'react';
import { getServerSession, type NextAuthOptions } from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import { asRole, type AppSession } from '@/lib/authz';
import { DEFAULT_CALLBACK, allowedCallbackHosts, onDashboardHost, safeCallback } from '@/lib/callback-url';
import { hostConfig, normalizeHost } from '@/lib/hosts';
import { resolveAccess, upsertUserOnSignIn, type Access } from '@/lib/roles';

/** Session cookie shared by the public and dashboard hosts. Only when COOKIE_DOMAIN is set and really covers both hosts. */
function sharedCookies(): NextAuthOptions['cookies'] {
  const domain = process.env.COOKIE_DOMAIN?.trim();
  if (!domain) return undefined;
  const bare = domain.replace(/^\./, '').toLowerCase();
  const { dashboardHost, publicOrigin } = hostConfig();
  const covers = (h: string) => normalizeHost(h).split(':')[0] === bare || normalizeHost(h).split(':')[0].endsWith('.' + bare);
  if (dashboardHost && publicOrigin && !(covers(dashboardHost) && covers(new URL(publicOrigin).host))) return undefined;
  const secure = (process.env.NEXTAUTH_URL ?? '').startsWith('https://');
  return { sessionToken: { name: `${secure ? '__Secure-' : ''}next-auth.session-token`, options: { domain, httpOnly: true, sameSite: 'lax', path: '/', secure } } };
}

/** The uid given to a session that predates its account: no account has this id, so the session can never match one. */
const REVOKED_UID = 'revoked';

export const buildAuthOptions = (): NextAuthOptions => ({
  // Getter: read at request time. Never let next-auth derive a dev secret (it is guessable).
  get secret() { return process.env.NEXTAUTH_SECRET; },
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID ?? '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
    }),
  ],
  pages: { signIn: '/signin', error: '/signin' },
  session: { strategy: 'jwt', maxAge: 60 * 60 * 24 * 7 },
  cookies: sharedCookies(),
  callbacks: {
    // After sign-in only go back to this site or the dashboard host (no open redirects).
    async redirect({ url, baseUrl }) {
      const safe = safeCallback(url, allowedCallbackHosts(baseUrl));
      if (!safe) return baseUrl + DEFAULT_CALLBACK;
      return safe.startsWith('/') ? onDashboardHost(safe, hostConfig().dashboardOrigin).replace(/^\//, baseUrl + '/') : safe;
    },
    // Only verified Google emails may sign in, and the user row is created/refreshed here. Deactivated users are refused.
    async signIn({ account, profile }) {
      const p = profile as { email?: string; email_verified?: boolean; name?: string; sub?: string } | undefined;
      if (account?.provider !== 'google' || p?.email_verified !== true || !p.email) return false;
      try {
        return (await upsertUserOnSignIn({ email: p.email, name: p.name, sub: p.sub ?? account.providerAccountId })).active;
      } catch (err) {
        console.error('sign-in user upsert failed', err);
        return false;
      }
    },
    // Re-resolved on every session read, so role changes and deactivation apply on the next request.
    async jwt({ token }) {
      const access: Access = token.email ? await resolveAccess(token.email) : { role: 'customer', active: true };
      token.role = access.role;
      token.active = access.active;
      // The session is tied to the account, not just the address: a freed email that someone else takes must not open the old owner's cookie.
      // Sessions issued before this have no uid; they keep working by email and adopt the id here, but only if the account already existed when
      // the cookie was issued (a fresh sign-in has no issue time yet). A cookie older than the account belongs to a previous holder of the address:
      // it is marked with a uid no account has, so it stays revoked even when next-auth re-issues the cookie with a newer issue time.
      if (access.id && !token.uid) {
        const issuedMs = typeof token.iat === 'number' ? token.iat * 1000 : undefined;
        token.uid = issuedMs !== undefined && access.createdAt && access.createdAt.getTime() > issuedMs ? REVOKED_UID : access.id;
      }
      token.gone = access.gone === true || (!!access.id && !!token.uid && token.uid !== access.id);
      return token;
    },
    async session({ session, token }) {
      // No user row holds this email any more (its email was changed or the row removed): no user on the session, and a flag so the browser signs out and drops the cookie.
      if (token.gone) { delete session.user; session.revoked = true; return session; }
      // Deactivated: the user stays on the session (server code answers 403 "Account is deactivated."), and the flag makes the browser sign out.
      if (token.active === false) session.revoked = true;
      if (session.user) {
        session.user.role = asRole(token.role);
        session.user.active = token.active !== false;
      }
      return session;
    },
  },
});

export const authOptions: NextAuthOptions = buildAuthOptions();

/** The session, resolved once per request: the dashboard layout and its page share one lookup instead of each paying for it. */
export const auth = cache(async (): Promise<AppSession> => {
  // The image build (DOCKER_BUILD=1) prerenders pages with no secrets and no request: there is no session to read.
  if (process.env.DOCKER_BUILD === '1') return null;
  if (!process.env.NEXTAUTH_SECRET) throw new Error('NEXTAUTH_SECRET is not set; refusing to verify sessions.');
  return (await getServerSession(authOptions)) as AppSession;
});
