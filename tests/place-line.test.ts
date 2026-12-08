import { describe, expect, it } from 'vitest';
import { placeLine, venueWithoutCity } from '@/lib/place-line';

describe('venueWithoutCity: the host often writes the city at the end of the address', () => {
  it('drops a trailing city name', () => expect(venueWithoutCity("Roxanne's, Andheri, Mumbai", 'Mumbai')).toBe("Roxanne's, Andheri"));
  it('drops the city and the state when the city label has both', () => expect(venueWithoutCity("Roxanne's, Andheri, Mumbai, Maharashtra", 'Mumbai, Maharashtra')).toBe("Roxanne's, Andheri"));
  it('drops only the city when the address stops there and the label has a state', () => expect(venueWithoutCity("Roxanne's, Andheri, Mumbai", 'Mumbai, Maharashtra')).toBe("Roxanne's, Andheri"));
  it('ignores case and extra spaces', () => expect(venueWithoutCity("Roxanne's,  Andheri ,  MUMBAI ", 'Mumbai')).toBe("Roxanne's, Andheri"));
  it('keeps an address that does not end with the city', () => expect(venueWithoutCity("Roxanne's, Andheri", 'Mumbai')).toBe("Roxanne's, Andheri"));
  it('keeps a city name that is only part of a longer segment', () => expect(venueWithoutCity('Mumbai Central Station, Dadar', 'Mumbai')).toBe('Mumbai Central Station, Dadar'));
  it('keeps a city name that is not at the end', () => expect(venueWithoutCity('Mumbai Arts Hall, Andheri', 'Mumbai')).toBe('Mumbai Arts Hall, Andheri'));
  it('drops the city when the host wrote it in the middle of the address', () => expect(venueWithoutCity("Roxanne's, Mumbai, Andheri", 'Mumbai')).toBe("Roxanne's, Andheri"));
  it('never empties the address: a venue that is only the city stays', () => expect(venueWithoutCity('Mumbai', 'Mumbai')).toBe('Mumbai'));
  it('leaves the address alone when there is no city', () => expect(venueWithoutCity('Roxanne, Mumbai', '')).toBe('Roxanne, Mumbai'));
});

describe('placeLine: the venue and the city, each once', () => {
  it('joins them with a comma', () => expect(placeLine("Roxanne's, Andheri", 'Mumbai')).toBe("Roxanne's, Andheri, Mumbai"));
  it('does not repeat a city already at the end of the address', () => expect(placeLine("Roxanne's, Andheri, Mumbai", 'Mumbai')).toBe("Roxanne's, Andheri, Mumbai"));
  it('keeps the state from the city label', () => expect(placeLine("Roxanne's, Andheri, Mumbai", 'Mumbai, Maharashtra')).toBe("Roxanne's, Andheri, Mumbai, Maharashtra"));
  it('works with only one of them', () => { expect(placeLine('', 'Mumbai')).toBe('Mumbai'); expect(placeLine('Hall', '')).toBe('Hall'); expect(placeLine(null, undefined)).toBe(''); });
});
