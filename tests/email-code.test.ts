import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CODE_TTL_MS, MAX_CODE_SENDS, MAX_CODE_TRIES, RESEND_AFTER_MS, UNVERIFIED_KEEP_MS, codeMatches, hashCode, isUuid, newCode } from '@/lib/email-code';

beforeEach(() => { process.env.NEXTAUTH_SECRET = 'test-secret'; });
afterEach(() => { vi.unstubAllEnvs(); });

describe('email-code', () => {
  it('keeps the limits the host-a-workshop form already had', () => {
    expect([CODE_TTL_MS, MAX_CODE_TRIES, MAX_CODE_SENDS, RESEND_AFTER_MS, UNVERIFIED_KEEP_MS]).toEqual([600_000, 5, 5, 60_000, 86_400_000]);
  });
  it('makes a six-digit code, zero-padded', () => {
    for (let i = 0; i < 50; i++) expect(newCode()).toMatch(/^\d{6}$/);
  });
  it('hashes the same id and code to the same value and another id to another', () => {
    expect(hashCode('a', '123456')).toBe(hashCode('a', '123456'));
    expect(hashCode('a', '123456')).not.toBe(hashCode('b', '123456'));
  });
  it('matches the right code and rejects a wrong one', () => {
    const hash = hashCode('a', '123456');
    expect(codeMatches('a', '123456', hash)).toBe(true);
    expect(codeMatches('a', '654321', hash)).toBe(false);
  });
  it('refuses to hash without a server secret', () => {
    vi.stubEnv('NEXTAUTH_SECRET', '');
    expect(() => hashCode('a', '123456')).toThrow(/NEXTAUTH_SECRET/);
  });
  it('recognises a uuid', () => {
    expect(isUuid('3f2b8c1e-8a47-4d63-9a7e-1c2d3e4f5a6b')).toBe(true);
    expect(isUuid('w12')).toBe(false);
    expect(isUuid(42)).toBe(false);
  });
});
