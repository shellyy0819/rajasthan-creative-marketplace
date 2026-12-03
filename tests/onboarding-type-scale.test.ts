import { describe, it, expect } from 'vitest';
import { readCss } from './helpers/css';

// The onboarding flow (welcome, step 1, step 2, done) takes its sizes from the site's type scale (see the rang-rajasthan-design skill),
// and on phones its fields follow the host form: 16px and 44px tall, because iOS Safari zooms the page in when a smaller field is focused.
describe('onboarding type scale', () => {
  const css = readCss();
  /** The declarations of the first rule with exactly this selector (outside any @media). */
  const rule = (selector: string) => {
    const at = css.indexOf(`${selector}{`);
    expect(at, `rule ${selector}`).toBeGreaterThan(-1);
    return css.slice(at, css.indexOf('}', at));
  };

  it('the intro line is 14px (the scale\'s intro size)', () => { expect(rule('.onboard-lead')).toContain('font-size:14px'); });
  it('title 18px and hints 11px stay on the scale', () => {
    expect(rule('.onboard-sub')).toContain('font-size:18px');
    expect(rule('.onboard-fine,.onboard-hint')).toContain('font-size:11px');
  });
  it('body text in lists, notes and the done screen is 12px', () => {
    for (const s of ['.onboard-points', '.onboard-note', '.onboard-next', '.onboard-done-link', '.onboard-banner']) expect(rule(s), s).toContain('font-size:12px');
    expect(rule('.onboard-form .onboard-check')).toContain('font-size:12px');
  });
  it('"Verified by Google" is a small note: 11px, not the browser\'s smaller default', () => { expect(rule('.onboard-verified')).toContain('font-size:11px'); });
  it('on phones (900px and below) fields are 16px and 44px tall, selects 14px (16px on iOS), and the +91 prefix matches its field', () => {
    const phone = css.slice(css.indexOf('@media(max-width:900px){.onboard-form'));
    const block = phone.slice(0, phone.indexOf('}}') + 2);
    expect(block).toMatch(/\.onboard-form input:not\(\[type='checkbox'\]\):not\(\[type='radio'\]\):not\(\[type='file'\]\),\.onboard-form textarea\{font-size:16px;min-height:44px\}/);
    expect(block).toMatch(/\.onboard-form select\{font-size:14px;min-height:44px\}/);
    expect(block).toMatch(/\.onboard-form \.onboard-prefix\{font-size:16px\}/);
    expect(css).toMatch(/@supports \(-webkit-touch-callout:none\)\{@media\(max-width:900px\)\{\.onboard-form select\{font-size:16px\}/);
  });
});
