import fs from 'node:fs';
import { describe, it, expect } from 'vitest';

describe('link rows stay visible on phones (source contract)', () => {
  const css = fs.readFileSync('src/app/globals.css', 'utf8').replace(/\s+/g, ' ');
  it('the header hides direct links of any nav on phones, so a link row must set its own display', () => {
    expect(css).toContain('nav > a { display: none; }'); // the rule this guards against is still there
    expect(/\.link-row a \{[^}]*display: inline-flex;/.test(css)).toBe(true); // .link-row a (0,1,1) beats nav > a (0,0,2)
  });
});
