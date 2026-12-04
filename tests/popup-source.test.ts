import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const norm = (s: string) => s.replace(/\s+/g, ' ');
const site = norm(readFileSync('src/app/globals.css', 'utf8'));
const css = norm(readFileSync('src/components/EngagementPopup.css', 'utf8'));
const layout = readFileSync('src/app/layout.tsx', 'utf8');
const rule = (src: string, selector: string) => new RegExp(`(?:^|[ }])${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(src)?.[1] ?? '';

describe('the popup is on every page', () => {
  it('is mounted in the root layout inside the auth provider, so it can read the session', () => {
    const start = layout.indexOf('<AuthProvider>'), end = layout.indexOf('</AuthProvider>');
    expect(layout).toContain("import { EngagementPopup } from '@/components/EngagementPopup'");
    const at = layout.indexOf('<EngagementPopup ');
    expect(at).toBeGreaterThan(start);
    expect(at).toBeLessThan(end);
  });
  it('is told whether any workshop is on, and which three to show, from the same list the workshops page uses', () => {
    expect(layout).toContain("import { getPopupWorkshops } from '@/lib/popup-workshops'");
    expect(layout).toMatch(/<EngagementPopup workshops=\{[^}]+\} \/>/);
  });
});

describe('the popup uses the same type scale and tokens as the rest of the site', () => {
  it('the headline is the site section-heading size; the lead is the 14px detail lead; the eyebrow is the site eyebrow', () => {
    expect(rule(css, '.popup-card h2')).toMatch(/font: 500 clamp\(22px, 2\.4vw, 26px\)\/1\.2 var\(--font-display\)/);
    expect(rule(css, '.popup-lead')).toMatch(/font-size: 14px; line-height: 1\.8/);
    expect(rule(site, '.detail .lead')).toMatch(/font-size: 14px/);
    expect(rule(css, '.popup-eyebrow')).toMatch(/font: 700 9px\/1 var\(--font-sans\); letter-spacing: 2px/);
    expect(rule(site, '.eyebrow')).toMatch(/font-size: 9px; letter-spacing: 2px/);
  });
  it('the wordmark is the 18px card-title face and the buttons keep the site 12px .button', () => {
    expect(rule(css, '.popup-brand')).toMatch(/font: 500 18px\/1 var\(--font-display\)/);
    expect(rule(site, '.workshop-card h3')).toMatch(/font: 500 18px var\(--font-display\)/);
    expect(rule(css, '.popup-cta')).not.toMatch(/font/);
    expect(rule(css, '.popup-dismiss')).toMatch(/font: 600 12px var\(--font-sans\)/);
  });
  it('nothing is larger than 26px or smaller than 9px, and there are no hex colours or font names', () => {
    const sizes = [...css.matchAll(/font(?:-size)?: (?:\d+ )?(?:clamp\()?(\d+)px/g)].map(m => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(4);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(9);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(26);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/font(?:-family)?:[^;]*(DM Sans|Arial|Helvetica|Georgia|serif)/i);
  });
  it('the buttons and the dismiss link are full 44px touch targets', () => {
    expect(rule(css, '.popup-cta')).toMatch(/min-height: 44px/);
    expect(rule(css, '.popup-dismiss')).toMatch(/min-height: 44px/);
  });
  it('the workshop pictures: a wider dialog, 12px titles, 11px dates, and a 9px host tag', () => {
    expect(rule(css, '.popup-card.popup-wide')).toMatch(/width: min\(640px, 100%\)/);
    expect(rule(css, '.popup-tile-title')).toMatch(/font: 600 12px\/1\.3 var\(--font-sans\)/);
    expect(rule(css, '.popup-tile-meta')).toMatch(/font-size: 11px/);
    expect(rule(css, '.popup-tag')).toMatch(/font: 600 9px\/1\.4 var\(--font-sans\)/);
  });
  it('the host tag is frosted glass from tokens: a see-through ink tint, a blur, and the white token for text', () => {
    const tag = rule(css, '.popup-tag');
    expect(tag).toMatch(/background: color-mix\(in srgb, var\(--ink\) 42%, transparent\)/);
    expect(tag).toMatch(/backdrop-filter: blur\(6px\)/);
    expect(tag).toMatch(/color: var\(--white\)/);
  });
  it('on a phone the pictures shrink, the date line goes and the title takes two lines', () => {
    const phone = /@media \(max-width: 600px\) \{(.*)$/.exec(css)![1];
    expect(rule(phone, '.popup-tile-meta')).toMatch(/display: none/);
    expect(rule(phone, '.popup-pic')).toMatch(/height: 98px/);
    expect(rule(phone, '.popup-tile-title')).toMatch(/-webkit-line-clamp: 2/);
  });
  it('has no close icon styles left', () => {
    expect(css).not.toContain('popup-close');
  });
  it('on a phone the small label goes away and the page-wide backdrop sits under the cookie banner', () => {
    expect(css).toMatch(/@media \(max-width: 600px\) \{[^@]*\.popup-eyebrow \{ display: none; \}/);
    const z = (src: string, sel: string) => Number(/z-index: (\d+)/.exec(rule(src, sel))?.[1]);
    expect(z(css, '.admin-modal.popup-backdrop')).toBeLessThan(z(site, '.cookie-banner'));
  });
});
