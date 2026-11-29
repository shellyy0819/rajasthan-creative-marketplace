import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

const css = readFileSync('src/app/globals.css', 'utf8');
/** The body of the first `@media (max-width: <px>px) { … }` block that contains `needle`. */
const media = (px: number, needle: string) => {
  const re = new RegExp(`@media \\(max-width: ${px}px\\) \\{([\\s\\S]*?)\\n\\}`, 'g');
  return [...css.matchAll(re)].map(m => m[1]).find(b => b.includes(needle));
};

describe('filter row on phones and tablets (/shop, /workshops)', () => {
  it('wraps and gives the search box its own line once four dropdowns no longer fit beside it', () => {
    const b = media(1100, '.filters')!;
    expect(b).toMatch(/\.filters \{ flex-wrap: wrap; \}/);
    expect(b).toMatch(/\.filters input \{ flex-basis: 100%; \}/);
  });
  it('lets the dropdowns grow to the row and Search be a full-width bar of the control height', () => {
    const b = media(1100, '.filters')!;
    expect(b).toMatch(/\.filters select \{[^}]*flex: 1 1 150px[^}]*width: auto/);
    expect(b).toMatch(/\.filters button \{[^}]*flex: 1 1 100%[^}]*height: var\(--control-h\)/);
  });
  it('puts two dropdowns on a row at 900px and below, so each label ("In person & online") can be read', () => {
    expect(media(900, '.filters select')).toMatch(/flex-basis: calc\(50% - 6px\)/);
  });
  it('no longer squeezes every dropdown into one row at 600px and below', () => {
    expect(media(600, '.filters select { flex: 1;')).toBeUndefined();
  });
});
