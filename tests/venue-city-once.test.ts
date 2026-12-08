import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { notificationMail } from '@/lib/workshop-notify';
import type { WorkshopRequest } from '@/lib/workshop-requests';

const request = (venue: string, city: string) => ({
  mode: 'in_person', kind: 'workshop', title: 'Bedazzling', description: 'x', startDate: '2026-12-20', endDate: '2026-12-20', startTime: '14:00', endTime: '17:00',
  venue, city, seats: null, prices: [], priceType: 'PAID', pricePaise: 99900, languages: [], images: [], hostName: 'Tinkerly',
}) as unknown as WorkshopRequest;

describe('the host-a-workshop email shows the city once', () => {
  it('when the host wrote the city at the end of the address', () => {
    const text = notificationMail(request("Roxanne's, Andheri, Mumbai", 'Mumbai, Maharashtra'), 'Workshop').text;
    expect(text).toContain("Where: Roxanne's, Andheri, Mumbai, Maharashtra\n");
  });
  it('and still adds the city when the address has none', () => {
    expect(notificationMail(request("Roxanne's, Andheri", 'Mumbai, Maharashtra'), 'Workshop').text).toContain("Where: Roxanne's, Andheri, Mumbai, Maharashtra\n");
  });
});

/** Every place that writes "venue, city" goes through the shared helper, so none of them repeats the city. */
describe('no page or mail joins the venue and the city by hand', () => {
  const files = [
    'src/lib/booking-notify.ts', 'src/components/WorkshopDetail.tsx', 'src/components/class/CraftDetail.tsx', 'src/components/class/CraftDetailTaped.tsx',
    'src/components/class/ClassDetail.tsx', 'src/components/class/ClassDetailTaped.tsx', 'src/app/workshops/[slug]/opengraph-image.tsx', 'src/app/workshops/[slug]/page.tsx',
  ];
  for (const f of files) {
    it(`${f} uses place-line`, () => {
      const src = readFileSync(f, 'utf8');
      expect(src).toMatch(/place-line/);
      expect(src).not.toMatch(/\[w\.venue, w\.city\]|\$\{w\.venue\}, \$\{w\.city\}|\{w\.venue\}\{w\.venue && w\.city/);
    });
  }
});
