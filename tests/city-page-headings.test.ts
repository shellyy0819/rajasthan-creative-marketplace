import fs from 'node:fs';
import { describe, it, expect } from 'vitest';

describe('city page headings (source contract)', () => {
  const src = fs.readFileSync('src/app/cities/[city]/page.tsx', 'utf8');
  it('names the city in the breadcrumb and the h1 only: handmade wording, no eyebrow, no subtitle', () => {
    expect(src).toContain('<h1>{noun} in {city}</h1>');
    expect(src).toContain("`${allHandmade ? 'Handmade products' : 'Products'} & workshops`");
    expect(src).not.toContain('Independent makers');
    expect(src).not.toContain('className="eyebrow"');
    expect(src).toContain('products.length > 0 && products.every(isHandmade)');
    expect(src.match(/<h2[^>]*>[^<]*\{city\}/g)).toBeNull();
  });
  it('counts the finds and workshops once, under the title, and shows a section heading only when both lists are on the page', () => {
    expect(src).toContain('<PlaceCounts finds={products.length} workshops={workshops.length} shopId="c-shop" workshopsId="c-ws" />');
    expect(src).toContain('<SectionTitle id="c-shop" both={both}>{allHandmade ? \'Handmade\' : \'Products\'}</SectionTitle>');
    expect(src).toContain('<SectionTitle id="c-ws" both={both}>Workshops</SectionTitle>');
    expect(src).toContain('const both = products.length > 0 && workshops.length > 0;');
    expect(src).not.toContain('className="muted"');   // the counts moved out of the headings
  });
  it('empty sections do not point at a filter this page lacks', () => {
    expect(src).not.toMatch(/different city or filter|another city or search/);
  });
});

describe('city page heading styles', () => {
  const css = fs.readFileSync('src/app/globals.css', 'utf8').replace(/\s+/g, ' ');
  it('the Workshops heading is styled exactly like the Products heading', () => {
    const section = /\.section h2,[^{]*\{ (font: [^;]+; letter-spacing: [^;]+;)/.exec(css)?.[1];
    expect(section).toBeTruthy();
    expect(css).toContain(`.workshop-band.stacked h2 { ${section}`);
  });
});

describe('the count line and section titles of a city or state page', () => {
  const state = fs.readFileSync('src/app/states/[state]/page.tsx', 'utf8');
  it('the state page does the same: no eyebrow, one count line, titles only when both lists show', () => {
    expect(state).not.toContain('className="eyebrow"');
    expect(state).toContain('<PlaceCounts finds={products.length} workshops={workshops.length} shopId="s-shop" workshopsId="s-ws" />');
    expect(state).toContain('<SectionTitle id="s-ws" both={both}>Workshops</SectionTitle>');
  });
});
