'use client';
import { SessionProvider } from 'next-auth/react';
import { SessionGuard } from './SessionGuard';

/** How often (seconds) an open tab re-reads the session, so a person deactivated or changed by an admin is signed out within a minute even if they only look at the page. Nobody signed in, nothing polled. */
export const SESSION_POLL_SECONDS = 60;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  return <SessionProvider refetchInterval={SESSION_POLL_SECONDS}><SessionGuard />{children}</SessionProvider>;
}
