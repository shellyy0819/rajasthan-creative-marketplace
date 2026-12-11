import fs from 'node:fs';
import { describe, it, expect } from 'vitest';

describe('link rows stay visible on phones (source contract)', () => {
  const css = fs.readFileSync('src/app/globals.css', 'utf8').replace(/\s+/g, ' ');
  it('the header hides direct links of any nav on phones, so a link row must set its own display', () => {
    expect(css).toContain('nav > a { display: none; }'); // the rule this guards against is still there
    expect(/\.link-row a \{[^}]*display: inline-flex;/.test(css)).toBe(true); // .link-row a (0,1,1) beats nav > a (0,0,2)
  });
  it('on phones the cities of a state sit two to a line, and a long name is cut instead of wrapping its pill', () => {
    const phone = /@media \(max-width: 560px\) \{ \.place-group \.link-row \{([^}]*)\}(.*?)\}\s*\}/.exec(css);
    expect(phone, 'the phone block for .place-group .link-row').toBeTruthy();
    expect(phone![1]).toMatch(/display: grid;/);
    expect(phone![1]).toMatch(/grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
    expect(css).toMatch(/\.place-group \.link-row a\.lr-wide \{ grid-column: 1 \/ -1; \}/);   // a long name takes the whole line
    expect(css).toMatch(/\.place-group \.link-row \.lr-label \{[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap;/);
  });
});
