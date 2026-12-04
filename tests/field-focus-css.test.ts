import { describe, it, expect } from 'vitest';
import { readCss } from './helpers/css';

// A focused text field shows ONE border, 2px (border plus an inset line), in the brand's dark green, and in red when it has an error.
// The site-wide focus ring (an orange outline 2px outside the element) stays for buttons, links, checkboxes and the rest.
describe('text field focus', () => {
  const css = readCss();
  const field = css.indexOf(":is(input:not([type='checkbox']");
  it('a focused text field, select or textarea has one border in the dark green, with no outer ring', () => {
    expect(field).toBeGreaterThan(-1);
    const rule = css.slice(field, css.indexOf('}', field) + 1);
    expect(rule).toMatch(/,select,textarea\):focus-visible\{outline:none;border-color:var\(--green\);box-shadow:inset 0 0 0 1px var\(--green\)\}$/);
  });
  it('checkboxes, radios, ranges, files, colours and buttons keep the site-wide ring: the field rule leaves them out', () => {
    const rule = css.slice(field, css.indexOf(':focus-visible', field));
    for (const type of ['checkbox', 'radio', 'range', 'file', 'color', 'button', 'submit', 'reset', 'image']) expect(rule).toContain(`[type='${type}']`);
  });
  it('a focused field with an error keeps the error colour, and that rule comes after the green one so it wins', () => {
    expect(field).toBeGreaterThan(-1);
    const invalid = css.indexOf(":is(input,select,textarea)[aria-invalid='true']:focus-visible{border-color:var(--danger);box-shadow:inset 0 0 0 1px var(--danger)}");
    expect(invalid).toBeGreaterThan(field);
  });
  it('the site-wide ring is still there, before the field rule, for everything else', () => {
    const ring = css.indexOf(':is(button,select,input,textarea,a):focus-visible{outline:2px solid var(--orange)');
    expect(ring).toBeGreaterThan(-1);
    expect(ring).toBeLessThan(field);
  });
  it('the onboarding form has no separate focus rule any more: the generic one covers it', () => {
    expect(css).not.toContain('.onboard-form :is(input,select,textarea):focus-visible');
  });
});
