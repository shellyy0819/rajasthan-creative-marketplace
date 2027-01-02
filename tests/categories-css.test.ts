import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = fs.readFileSync('src/app/categories/categories.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');
const global = fs.readFileSync('src/app/globals.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');

describe('category page styles line up with the page heading', () => {
  it('the category list and pagination use the same side padding as .page-head and .crumbs (8.5%)', () => {
    expect(global).toMatch(/\.page-head \{ padding: 56px 8\.5% 12px;/);
    expect(global).toMatch(/\.crumbs \{[^}]*padding: 22px 8\.5% 0;/);
    expect(css).toMatch(/\.cat-list \{[^}]*padding: 0 8\.5% 64px;/);
    expect(css).toMatch(/\.cat-pages \{[^}]*padding: 8px 8\.5% 64px;/);
  });
  it('the home block list adds no side padding of its own (its section already has it)', () => {
    expect(css).toMatch(/\.cat-list-home \{ padding: 0 0 24px;/);
  });
  it('every category block has the same height: equal rows, blocks fill their cell, names clamp at two lines', () => {
    expect(css).toMatch(/\.cat-list \{[^}]*grid-auto-rows: 1fr;/);
    expect(css).toMatch(/\.cat-list li \{ display: flex; \}/);
    expect(css).toMatch(/\.cat-list a \{[^}]*flex: 1;[^}]*min-height: 78px;/);
    expect(css).toMatch(/\.cat-card-name > span:not\(\.cat-thumb\) \{[^}]*-webkit-line-clamp: 2;/);
  });
});

describe('category page title row', () => {
  it('keeps Share at the right edge, level with the bottom of the title, and lets a long name wrap beside it', () => {
    expect(css).toMatch(/\.cat-title-row \{[^}]*display: flex;[^}]*align-items: flex-end;[^}]*justify-content: space-between;/);
    expect(css).toMatch(/\.cat-title-row h1 \{ min-width: 0; overflow-wrap: anywhere; \}/);
    expect(css).toMatch(/\.cat-title-row \.share-slot \{ flex: none; margin: 0 0 12px; \}/);
  });
});
