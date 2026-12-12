// @vitest-environment jsdom
import React from 'react';
import fs from 'node:fs';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import { WhyChoose } from '@/components/WhyChoose';

afterEach(cleanup);

const norm = (s: string) => s.replace(/\s+/g, ' ');
const site = norm(fs.readFileSync('src/app/globals.css', 'utf8'));
const rule = (selector: string) => new RegExp(`(?:^|[ }])${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(site)?.[1] ?? '';

describe('WhyChoose (home page, "Why Choose Craftofy")', () => {
  it('is a region named by its heading, with an ordered list of four numbered reasons', () => {
    render(<WhyChoose />);
    const region = screen.getByRole('region', { name: 'Why Choose Craftofy' });
    expect(within(region).getByRole('heading', { level: 2 }).textContent).toBe('Why Choose Craftofy');
    const items = within(region).getAllByRole('listitem');
    expect(items).toHaveLength(4);
    items.forEach((li, i) => {
      expect(li.querySelector('.why-num')!.textContent).toBe(`0${i + 1}`);
      expect(li.querySelector('h3')!.textContent!.trim().length).toBeGreaterThan(3);
      expect(li.querySelector('p')!.textContent!.trim().length).toBeGreaterThan(10);
    });
    expect(new Set(items.map(li => li.querySelector('h3')!.textContent)).size).toBe(4);
  });
  it('numbers and icons are hidden from screen readers and there is nothing to tab through', () => {
    const { container } = render(<WhyChoose />);
    const hidden = container.querySelectorAll('.why-num, svg');
    expect(hidden).toHaveLength(8);
    for (const el of Array.from(hidden)) expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('a, button')).toBeNull();
  });
  it('replaces the old promise strip and sits after the first product shelf, before the trending row', () => {
    const src = fs.readFileSync('src/app/page.tsx', 'utf8');
    expect(src).not.toMatch(/ValueProps/);
    expect(site).not.toMatch(/\.value-props/);
    const at = (s: string) => src.indexOf(s);
    // buyer order: hero, trending, categories, finds, workshops, (maker call to action, hidden for now), places list, why choose last, just above the footer
    const order = [src.search(/<Hero[\s>]/), at('<TrendingSection />'), at('<ShopByCategory />'), at('<HomeShelf />'), at('<HomeWorkshops />'), at('id="makers"'), at('aria-label="Explore by state and city"'), at('<WhyChoose />')];
    expect(order.every(n => n > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
  it('follows the site type scale and tokens', () => {
    expect(site).toMatch(/\.why h2,/); // the site section heading: 500 clamp(32px, 4vw, 45px)
    expect(rule('.why-head p')).toMatch(/font-size: 14px/);
    expect(rule('.why-head p')).toMatch(/color: var\(--muted-2\)/);
    expect(rule('.why h3')).toMatch(/font: 500 18px\/1\.2 var\(--font-display\)/);
    expect(rule('.why li p')).toMatch(/font-size: 12px/);
    expect(rule('.why-num')).toMatch(/font-size: 11px/);
    expect(rule('.why li')).toMatch(/background: var\(--card-2\)/);
    expect(rule('.why li')).toMatch(/border: 1px solid var\(--line-green\)/);
    const block = site.slice(site.indexOf('.why {'), site.indexOf('/* Listing requests'));
    expect(block).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
  it('on phones each card is a compact two-column row (icon left, text right, no number) with a single column of cards', () => {
    const phone = site.slice(site.indexOf('@media (max-width: 600px) { .why {'));
    expect(phone).toMatch(/\.why ol \{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
    expect(phone).toMatch(/\.why li \{[^}]*grid-template-columns: 32px minmax\(0, 1fr\)/);
    expect(phone).toMatch(/\.why-top \{[^}]*flex-direction: column/);
    expect(phone).toMatch(/\.why-num \{\s*display: none;/);   // phones keep only the icon; the markup (and the numbers on laptops) is unchanged
  });
});
