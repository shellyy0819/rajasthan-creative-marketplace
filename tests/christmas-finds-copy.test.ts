import { describe, expect, it } from 'vitest';
import { christmasFindsCopy } from '@/lib/christmas-finds-copy';

const at = (...cities: string[]) => cities.map(city => ({ city }));
const title = (...cities: string[]) => christmasFindsCopy(at(...cities)).title;

describe('Christmas Finds copy (title, description, lead)', () => {
  it('names one city', () => {
    expect(title('Jaipur')).toBe('Christmas gifts India online | Buy in Jaipur');
  });
  it('joins two cities with & and three with commas and &', () => {
    expect(title('Jaipur', 'Udaipur')).toBe('Christmas gifts India online | Buy in Jaipur & Udaipur');
    expect(title('Jaipur', 'Udaipur', 'Mumbai')).toBe('Christmas gifts India online | Buy in Jaipur, Udaipur & Mumbai');
  });
  it('keeps the first three and says "& more" for the rest', () => {
    expect(title('Jaipur', 'Udaipur', 'Mumbai', 'Pune')).toBe('Christmas gifts India online | Buy in Jaipur, Udaipur, Mumbai & more');
  });
  it('counts a city once however often or however spelled, in order of first appearance', () => {
    expect(title('Jaipur', 'Udaipur', 'Jaipur', ' jaipur ')).toBe('Christmas gifts India online | Buy in Jaipur & Udaipur');
  });
  it('ignores blank cities, and with none at all says handmade gifts from makers across India', () => {
    expect(title('', '  ', 'Jaipur')).toBe('Christmas gifts India online | Buy in Jaipur');
    const none = christmasFindsCopy([]);
    expect(none.cities).toBe('');
    expect(none.title).toBe('Christmas gifts India online | Buy handmade gifts from makers across India');
    expect(none.description).toContain('Christmas gifts');
  });
  it('the description names Christmas gifts, India and the cities, within 160 characters', () => {
    const c = christmasFindsCopy(at('Jaipur', 'Udaipur', 'Mumbai'));
    expect(c.cities).toBe('Jaipur, Udaipur & Mumbai');
    for (const word of ['Christmas gifts', 'India', 'Jaipur, Udaipur & Mumbai']) expect(c.description).toContain(word);
    expect(c.description.length).toBeLessThanOrEqual(160);
    expect(c.lead).toContain('Jaipur, Udaipur & Mumbai');
  });
});
