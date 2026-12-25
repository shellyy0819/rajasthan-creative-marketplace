// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/components/CityInput', () => ({ CityInput: ({ required }: { required?: boolean }) => <input aria-label="City" name="cityRef" required={required} /> }));
vi.mock('@/components/ImageUploader', () => ({ ImageUploader: () => <input type="hidden" name="images" value="https://img.test/a.jpg" /> }));
vi.mock('@/components/RequestReceived', () => ({ RequestReceived: ({ done }: { done: { confirmed: boolean; notified: boolean } }) => <p data-testid="received">received confirmed={String(done.confirmed)} notified={String(done.notified)}</p> }));

import { HostWorkshopButton } from '@/components/HostWorkshopButton';

const fetchMock = vi.fn();
const topics = [{ id: 1, name: 'Yoga' }];
const val = (label: RegExp | string, v: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: v } });
const next = () => fireEvent.click(screen.getByRole('button', { name: /^next/i }));
const reply = (body: unknown) => ({ ok: true, status: 201, json: async () => body });

beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock); window.history.replaceState(null, '', '/workshops'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

/** The in-person path to the last step, paid or free. */
function toStepThree({ paid }: { paid: boolean }) {
  render(<HostWorkshopButton topics={topics} />);
  fireEvent.click(screen.getByRole('button', { name: /host a workshop/i }));
  val(/event title/i, 'Clay day'); val(/^type/i, 'workshop'); val(/what happens/i, 'Bowls.'); next();
  val(/start date/i, '2027-02-05'); val(/^city/i, 'Jodhpur'); val(/venue and address/i, 'Studio 9');
  if (paid) { val(/^price$/i, 'paid'); val(/price per person/i, '1199'); }
  next();
  val(/host, studio/i, 'Clay Studio'); val(/your name/i, 'Asha'); val(/phone number/i, '9989898999'); val(/^email/i, 'asha@example.com');
}
const send = () => fireEvent.click(screen.getByRole('button', { name: /send details/i }));

describe('Want to include any discount?', () => {
  it('is offered only for a paid workshop, with both fields optional', () => {
    render(<HostWorkshopButton topics={topics} />);
    fireEvent.click(screen.getByRole('button', { name: /host a workshop/i }));
    val(/event title/i, 'Clay day'); val(/^type/i, 'workshop'); val(/what happens/i, 'Bowls.'); next();
    expect(screen.queryByText(/want to include any discount/i)).toBeNull();
    val(/^price$/i, 'paid');
    expect(screen.getByText(/want to include any discount/i)).toBeTruthy();
    expect((screen.getByLabelText(/discounted price/i) as HTMLInputElement).required).toBe(false);
    expect((screen.getByLabelText(/valid till/i) as HTMLInputElement).required).toBe(false);
    expect((screen.getByLabelText(/valid till/i) as HTMLInputElement).type).toBe('datetime-local');
    expect((screen.getByLabelText(/condition/i) as HTMLInputElement).required).toBe(false);
    expect((screen.getByLabelText(/condition/i) as HTMLInputElement).maxLength).toBe(200);
    val(/^price$/i, 'free');
    expect(screen.queryByText(/want to include any discount/i)).toBeNull();
  });
  it('sends the price in rupees and the end with the details; empty fields send nothing', async () => {
    fetchMock.mockResolvedValue(reply({ id: 'r1', email: 'asha@example.com', status: 'unverified' }));
    toStepThree({ paid: true });
    val(/discounted price/i, '999'); val(/valid till/i, '2027-01-31T18:00'); val(/condition/i, 'Bring one more person');
    send();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ priceType: 'PAID', priceRupees: 1199, discountRupees: 999, discountUntil: '2027-01-31T18:00', discountCondition: 'Bring one more person' });
    cleanup(); fetchMock.mockClear();
    toStepThree({ paid: true });
    send();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).not.toHaveProperty('discountRupees');
    expect(body).not.toHaveProperty('discountUntil');
    expect(body).not.toHaveProperty('discountCondition');
  });
  it('a server message about the discount shows under that field', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: 'discountRupees must be lower than the normal price (Rs. 1199).' }) });
    toStepThree({ paid: true });
    val(/discounted price/i, '1500');
    send();
    expect(await screen.findByText(/discounted price must be lower than the normal price/i)).toBeTruthy();
  });
});

describe('the emailed code', () => {
  it('is asked for as before when the server says unverified', async () => {
    fetchMock.mockResolvedValue(reply({ id: 'r1', email: 'asha@example.com', status: 'unverified' }));
    toStepThree({ paid: false }); send();
    expect(await screen.findByText(/please verify your email/i)).toBeTruthy();
  });
  it('is skipped when the server says this address is already verified: straight to the confirmed screen', async () => {
    fetchMock.mockResolvedValue(reply({ id: 'r1', email: 'asha@example.com', status: 'received', verified: true, notified: true }));
    toStepThree({ paid: false }); send();
    expect((await screen.findByTestId('received')).textContent).toBe('received confirmed=true notified=true');
    expect(screen.queryByText(/please verify your email/i)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1); // no verify call
  });
});
