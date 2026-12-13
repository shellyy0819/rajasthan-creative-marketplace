import fs from 'node:fs';
import { describe, it, expect } from 'vitest';

describe('the draft privacy and terms pages are not on the site', () => {
  it('has no route for either', () => {
    expect(fs.existsSync('src/app/privacy')).toBe(false);
    expect(fs.existsSync('src/app/terms')).toBe(false);
  });
});
