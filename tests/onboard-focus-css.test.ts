import { describe, it, expect } from 'vitest';
import { readCss } from './helpers/css';

// The site-wide focus ring is an outline 2px OUTSIDE the field, which next to the field's own border reads as two borders.
// Onboarding fields swap it for one border: 2px (border + inset line) in the focus colour, red when the field has an error.
describe('onboarding field focus', () => {
  const css = readCss();
  it('shows one border in the focus colour instead of the detached outer ring', () => {
    expect(css).toMatch(/\.onboard-form :is\(input,select,textarea\):focus-visible\{outline:none;border-color:var\(--orange\);box-shadow:inset 0 0 0 1px var\(--orange\)/);
  });
  it('keeps the error colour on a focused field that has an error', () => {
    expect(css).toMatch(/\.onboard-form :is\(input,select,textarea\)\[aria-invalid='true'\]:focus-visible\{border-color:var\(--danger\);box-shadow:inset 0 0 0 1px var\(--danger\)/);
  });
  it('leaves the site-wide focus ring alone for every other field', () => {
    expect(css).toMatch(/:is\(button,select,input,textarea,a\):focus-visible\{outline:2px solid var\(--orange\)/);
  });
});
