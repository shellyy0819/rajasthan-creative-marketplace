import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PlaceCounts, SectionTitle } from '@/components/PlaceCounts';

const counts = (finds: number, workshops: number) => renderToStaticMarkup(<PlaceCounts finds={finds} workshops={workshops} shopId="c-shop" workshopsId="c-ws" />);

describe('PlaceCounts', () => {
  it('says "36 finds" alone, as plain text, for a place with only products', () => {
    expect(counts(36, 0)).toBe('<p class="page-count"><span>36 finds</span></p>');
  });
  it('says "1 find" and "1 workshop" in the singular', () => {
    expect(counts(1, 0)).toContain('1 find<');
    expect(counts(0, 1)).toContain('1 workshop<');
  });
  it('says "2 workshops" alone for a place with only workshops', () => {
    expect(counts(0, 2)).toBe('<p class="page-count"><span>2 workshops</span></p>');
  });
  it('with both, each count jumps to its list', () => {
    const html = counts(36, 2);
    expect(html).toContain('<a href="#c-shop">36 finds</a>');
    expect(html).toContain('<a href="#c-ws">2 workshops</a>');
    expect(html).toContain('aria-hidden="true">·</span>');
  });
  it('shows nothing for a place with neither', () => {
    expect(counts(0, 0)).toBe('');
  });
});

describe('SectionTitle', () => {
  it('is a visible heading row when both lists are on the page', () => {
    expect(renderToStaticMarkup(<SectionTitle id="c-shop" both>Handmade</SectionTitle>)).toBe('<div class="section-heading"><h2 id="c-shop">Handmade</h2></div>');
  });
  it('is for screen readers only when there is one list: the page title and the count already say it', () => {
    expect(renderToStaticMarkup(<SectionTitle id="c-shop" both={false}>Handmade</SectionTitle>)).toBe('<h2 id="c-shop" class="sr-only">Handmade</h2>');
  });
});
