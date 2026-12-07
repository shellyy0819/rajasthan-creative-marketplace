// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';

const props = vi.hoisted(() => ({ last: undefined as Record<string, unknown> | undefined }));
vi.mock('next-auth/react', () => ({
  SessionProvider: (p: Record<string, unknown>) => { props.last = p; return <>{p.children as never}</>; },
  useSession: () => ({ data: null }), getSession: vi.fn(), signOut: vi.fn(),
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ refresh: vi.fn() }) }));

import { AuthProvider, SESSION_POLL_SECONDS } from '@/components/AuthProvider';

describe('AuthProvider', () => {
  it('re-reads the session every minute, so an idle open tab of a deactivated person is signed out by SessionGuard', () => {
    render(<AuthProvider><p>page</p></AuthProvider>);
    expect(SESSION_POLL_SECONDS).toBe(60);
    expect(props.last?.refetchInterval).toBe(60);
  });
});
