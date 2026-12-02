import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../src/app/api');
const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap(e => (e.isDirectory() ? files(path.join(dir, e.name)) : e.name === 'route.ts' ? [path.join(dir, e.name)] : []));

// A deactivated person must not act. Every API route that reads the session either goes through a gate that refuses them
// (requireUser, requireStaff, requireAdmin) or checks `active` itself. A new route that reads the session some other way fails here.
describe('API routes and deactivated accounts', () => {
  const readers = files(root).filter(f => /\bauth\(\)/.test(fs.readFileSync(f, 'utf8')));
  it('finds the routes that read the session', () => { expect(readers.length).toBeGreaterThan(20); });
  for (const f of readers) {
    it(`${path.relative(root, f)} refuses or ignores a deactivated account`, () => {
      const src = fs.readFileSync(f, 'utf8');
      expect(/require(User|Staff|Admin)\(|adminGate\(|staffGate\(|\.active\s*[!=]==?\s*false/.test(src)).toBe(true);
    });
  }
});
