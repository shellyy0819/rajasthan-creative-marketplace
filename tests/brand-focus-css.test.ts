import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = fs.readFileSync('src/app/globals.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');

describe('the logo link', () => {
  it('shows no focus box, and the rule is more specific than the site-wide link focus ring so it wins', () => {
    expect(css).toMatch(/\.brand:focus-visible \{ outline: none; \}/);
    expect(css).toMatch(/:is\(button, select, input, textarea, a\):focus-visible \{ outline: 2px solid var\(--orange\)/);
  });
});

describe('buttons', () => {
  it('show no orange focus ring, whether a real button or a link drawn as one, and the rule comes after the site-wide ring', () => {
    const rule = /:is\(button, a\.button, \[role='button'\]\):focus-visible \{ outline: none; \}/;
    expect(css).toMatch(rule);
    expect(css.search(rule)).toBeGreaterThan(css.search(/:is\(button, select, input, textarea, a\):focus-visible \{ outline: 2px solid var\(--orange\)/));
  });
  it('the ring stays for ordinary links and for checkboxes', () => {
    expect(css).toMatch(/:focus-visible \{ outline: 2px solid var\(--orange\); outline-offset: 2px; \}/);
    expect(css).not.toMatch(/a:focus-visible \{ outline: none/);
  });
});
