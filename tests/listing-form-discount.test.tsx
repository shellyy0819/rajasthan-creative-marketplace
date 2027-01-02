// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/components/CityInput', () => ({ CityInput: ({ required, defaultText }: { required?: boolean; defaultText?: string }) => <input aria-label="City" name="cityRef" required={required} defaultValue={defaultText} /> }));
vi.mock('@/components/ImageUploader', () => ({ ImageUploader: () => <input type="hidden" name="images" value="https://img.test/a.jpg" /> }));

import { ListingForm } from '@/components/ListingForm';
import type { Workshop } from '@/lib/types';

const fetchMock = vi.fn();
const topics = [{ id: 1, name: 'Yoga' }];
const inPerson = {
  id: 'w1', title: 'Clay day', type: 'PAID', pricePaise: 119900, kind: 'workshop', mode: 'in_person', topicId: null, city: 'Jodhpur', cityId: 3, citySlug: 'jodhpur', venue: 'Studio 9',
  date: '2099-02-05', time: '10:00', endsOn: null, seats: 10, booked: 0, host: 'Studio', description: 'Bowls.', status: 'DRAFT', platform: null, schedule: null, languages: [], level: null,
  experience: null, certifications: null, freeTrial: false, freeTrialDays: null, makes: [], included: [], bring: [], minAge: null, whatsapp: null, instagram: '@studio', website: null, images: [], prices: [],
  discountPricePaise: 99900, discountUntil: '2099-01-31T12:30:00.000Z', discountCondition: 'Book before 5 Jan',
} as unknown as Workshop;
const online = {
  ...inPerson, id: 'w2', title: 'Morning Flow', kind: 'class', mode: 'online', city: null, cityId: null, venue: null, seats: null, platform: 'Zoom', schedule: { days: ['mon'], time: '07:00', durationMin: 60 },
  endsOn: '2099-03-01', prices: [{ label: 'Monthly', amountPaise: 150000, sessions: 12 }], pricePaise: 150000, discountPricePaise: 120000, discountUntil: undefined,
} as unknown as Workshop;
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe.each([['admin', false], ['seller', true]])('editing a workshop (%s)', (_who, sellerMode) => {
  it('shows the saved discount price and end (India time) in the edit form', () => {
    render(<ListingForm topics={topics} workshop={inPerson} sellerMode={sellerMode} onSaved={vi.fn()} onClose={vi.fn()} />);
    expect((screen.getByLabelText(/discounted price/i) as HTMLInputElement).value).toBe('999');
    expect((screen.getByLabelText(/valid till/i) as HTMLInputElement).value).toBe('2099-01-31T18:00'); // 12:30 UTC is 18:00 in India
    expect((screen.getByLabelText(/condition/i) as HTMLInputElement).value).toBe('Book before 5 Jan');
  });
  it('sends a changed price and the same end; clearing both sends null so the discount is removed', async () => {
    fetchMock.mockResolvedValue(ok(inPerson));
    render(<ListingForm topics={topics} workshop={inPerson} sellerMode={sellerMode} onSaved={vi.fn()} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/discounted price/i), { target: { value: '899' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0][1].method).toBe('PATCH');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ discountPricePaise: 89900, discountUntil: '2099-01-31T18:00', discountCondition: 'Book before 5 Jan' });
    cleanup(); fetchMock.mockClear();
    render(<ListingForm topics={topics} workshop={inPerson} sellerMode={sellerMode} onSaved={vi.fn()} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/discounted price/i), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(/valid till/i), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(/condition/i), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ discountPricePaise: null, discountUntil: null, discountCondition: null });
  });
  it('an online class with price plans has it too', () => {
    render(<ListingForm topics={topics} workshop={online} sellerMode={sellerMode} onSaved={vi.fn()} onClose={vi.fn()} />);
    expect((screen.getByLabelText(/discounted price/i) as HTMLInputElement).value).toBe('1200');
    expect((screen.getByLabelText(/valid till/i) as HTMLInputElement).value).toBe('');
  });
});

describe('a free workshop being edited', () => {
  it('has no discount fields', () => {
    render(<ListingForm topics={topics} workshop={{ ...inPerson, type: 'FREE', pricePaise: 0, discountPricePaise: undefined, discountUntil: undefined } as unknown as Workshop} onSaved={vi.fn()} onClose={vi.fn()} />);
    expect(screen.queryByLabelText(/discounted price/i)).toBeNull();
  });
});
