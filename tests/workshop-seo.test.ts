import { describe, it, expect } from 'vitest';
import { workshopTitle, workshopDescription, shortDay, longDay } from '@/lib/workshop-seo';
import type { Workshop } from '@/lib/types';

const base = { title: 'Bedazzling', description: 'Pick your favorite design and bedazzle a glass tumbler.', kind: 'workshop', mode: 'in_person', platform: null, host: 'Tinkerly', city: 'Mumbai', cityState: 'Maharashtra', venue: "Roxanne's, Andheri, Mumbai", date: '2026-12-20', time: '14:00', endsOn: null, schedule: null } as Pick<Workshop, 'title' | 'description' | 'kind' | 'mode' | 'platform' | 'host' | 'city' | 'cityState' | 'venue' | 'date' | 'time' | 'endsOn' | 'schedule'>;

describe('date and time wording', () => {
  it('writes the day the way people search it', () => {
    expect(shortDay('2026-12-20')).toBe('20 Dec');
    expect(longDay('2026-12-20')).toBe('Sun 20 Dec 2026');
    expect(longDay('2026-01-01')).toBe('Thu 1 Jan 2026');
  });
});

describe('workshopTitle', () => {
  it('names the kind, the city and the date of a one-off in-person workshop', () => {
    expect(workshopTitle(base)).toBe('Bedazzling — in-person workshop in Mumbai, 20 Dec');
  });
  it('drops the date when it would make the title too long, and for a recurring session', () => {
    expect(workshopTitle({ ...base, title: 'Hand painted terracotta planters for beginners' })).toBe('Hand painted terracotta planters for beginners — in-person workshop in Mumbai');
    expect(workshopTitle({ ...base, schedule: { repeat: 'weekly', days: ['sun'], time: '14:00', durationMin: 90 } as any })).toBe('Bedazzling — in-person workshop in Mumbai');
  });
  it('keeps the online wording, and says hybrid is both', () => {
    expect(workshopTitle({ ...base, kind: 'class', mode: 'online' })).toBe('Bedazzling — online class');
    expect(workshopTitle({ ...base, mode: 'hybrid' })).toContain('in-person and online workshop in Mumbai');
  });
});

describe('workshopDescription', () => {
  it('puts kind, date, place with the country, price and host first, then the host\'s own words', () => {
    expect(workshopDescription(base, '₹999')).toBe("Offline in-person workshop · Sun 20 Dec 2026, 2:00 pm · Roxanne's, Andheri, Mumbai, India · ₹999 · Hosted by Tinkerly. Pick your favorite design and bedazzle a glass tumbler.");
  });
  it('says "in a cafe" only when the venue is one, and keeps hybrid as it was', () => {
    expect(workshopDescription({ ...base, venue: 'Blue Door Cafe, Bandra' }, 'Free')).toMatch(/^Offline in-person workshop in a cafe · /);
    expect(workshopDescription({ ...base, venue: 'Café Mondegar, Colaba' }, 'Free')).toMatch(/^Offline in-person workshop in a cafe · /);
    expect(workshopDescription({ ...base, venue: 'Cafeteria Block, Andheri' }, 'Free')).not.toContain('cafe');
    expect(workshopDescription(base, 'Free')).not.toContain('cafe');
    expect(workshopDescription({ ...base, mode: 'hybrid' }, 'Free')).toMatch(/^In person and online · /);
  });
  it('shows the city once even when the venue already ends with it', () => {
    expect(workshopDescription(base, '₹999').match(/Mumbai/g)).toHaveLength(1);
  });
  it('says online, the platform and no place for an online class', () => {
    const d = workshopDescription({ ...base, kind: 'class', mode: 'online', platform: 'Zoom', venue: null, city: null }, 'Free');
    expect(d).toBe('Online class on Zoom · Sun 20 Dec 2026, 2:00 pm · Free · Hosted by Tinkerly. Pick your favorite design and bedazzle a glass tumbler.');
    expect(d).not.toContain('India');
  });
  it('describes a recurring session by its schedule, and a multi-day one by its end day', () => {
    expect(workshopDescription({ ...base, schedule: { repeat: 'weekly', days: ['sun'], time: '14:00', durationMin: 90 } as any }, 'Free')).toContain('Sun at 2:00 pm, 90 min');
    expect(workshopDescription({ ...base, endsOn: '2026-12-22' }, 'Free')).toContain('Sun 20 Dec 2026, 2:00 pm to 22 Dec');
  });
});
