// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, act } from '@testing-library/react';
import { SellerOnboarding } from '@/components/SellerOnboarding';
import type { Craft } from '@/components/onboarding/StepCraft';

// Onboarding shows its messages in ONE toast at a time (red for an error, green for a success) instead of under the fields.
// The wrong field keeps its red border (aria-invalid) and takes focus. Continue and Finish look disabled (dimmed, aria-disabled) until every mandatory field is filled,
// but they still take the click: it says in a toast what is missing, because a button that silently does nothing reads as broken.
const props = { initialName: 'Chai Maker', initialEmail: 'c@x.co', postsUrl: '/dashboard/posts', postsUrlNew: '/dashboard/posts?new=1' };
const valid: Craft = {
  brandName: 'Meera Pottery', category: 'Pottery', newCategory: '', description: 'Hand-thrown mugs.', city: { ref: 'REF-KOTA', label: 'Kota, Rajasthan', state: 'Rajasthan' },
  instagram: '@meerapottery', website: '', logoUrl: '', contactMethods: ['instagram'], sameAsMobile: true, whatsapp: '',
};
const KOTA = [{ label: 'Kota, Rajasthan', name: 'Kota', state: 'Rajasthan', ref: 'REF-KOTA' }];
let onboardingResponse: () => Response | Promise<Response>;

beforeEach(() => {
  sessionStorage.clear();
  onboardingResponse = () => ({ ok: true, status: 200, json: () => Promise.resolve({ status: 'ok' }) } as Response);
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/categories') return { ok: true, status: 200, json: () => Promise.resolve(['Pottery', 'Textiles']) } as Response;
    if (url.startsWith('/api/places')) return { ok: true, status: 200, json: () => Promise.resolve(KOTA) } as Response;
    if (url === '/api/onboarding') return onboardingResponse();
    return { ok: false, status: 404, json: () => Promise.resolve({}) } as Response;
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

async function openStep2(over: Partial<Craft> = {}, mobile = '9876543210') {
  sessionStorage.setItem('craftofy.onboarding', JSON.stringify({ email: 'c@x.co', step: 2, fullName: 'Chai Maker', mobile, craft: { ...valid, ...over } }));
  render(<SellerOnboarding {...props} />);
  await screen.findByText('Step 2 of 2: Your business');
  await waitFor(() => expect(screen.getByRole('option', { name: 'Textiles' })).toBeTruthy());
}
const finishButton = () => screen.getByRole('button', { name: 'Finish and add my first product' }) as HTMLButtonElement;
const continueButton = () => screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement;
const toast = () => document.querySelector('.rr-toast');
const inlineErrors = () => document.querySelectorAll('.field-error, .onboard-banner');

describe('onboarding step 1', () => {
  it('Continue looks disabled until the name and the mobile number are filled, and clicking it says what is missing', () => {
    render(<SellerOnboarding {...props} />);
    expect(continueButton().getAttribute('aria-disabled')).toBe('true'); // the name is prefilled, the mobile is empty
    expect(continueButton().disabled).toBe(false); // not a hard disable: the click must reach us
    expect(continueButton().className).toContain('is-disabled');
    fireEvent.click(continueButton());
    expect(toast()!.textContent).toContain('Enter a 10-digit mobile number.');
    expect(screen.queryByText('Step 2 of 2: Your business')).toBeNull();
    fireEvent.change(screen.getByLabelText(/Mobile number/), { target: { value: '9' } });
    expect(continueButton().getAttribute('aria-disabled')).toBeNull();
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: '  ' } });
    expect(continueButton().getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(continueButton());
    expect(toast()!.textContent).toContain('Enter your full name.');
  });
  it('a mobile number that is filled but wrong gives one red toast, the red border and focus, and nothing under the field', () => {
    render(<SellerOnboarding {...props} />);
    const mobile = screen.getByLabelText(/Mobile number/) as HTMLInputElement;
    fireEvent.change(mobile, { target: { value: '12345' } });
    fireEvent.click(continueButton());
    const t = toast()!;
    expect(t.className).toContain('error');
    expect(t.getAttribute('role')).toBe('alert');
    expect(t.textContent).toContain('Enter a 10-digit mobile number.');
    expect(document.querySelectorAll('.rr-toast')).toHaveLength(1);
    expect(mobile.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(mobile);
    expect(inlineErrors()).toHaveLength(0);
    expect(screen.queryByText('Step 2 of 2: Your business')).toBeNull();
  });
  it('fixing the number and continuing goes on to step 2 without a toast', async () => {
    render(<SellerOnboarding {...props} />);
    fireEvent.change(screen.getByLabelText(/Mobile number/), { target: { value: '9876543210' } });
    fireEvent.click(continueButton());
    await screen.findByText('Step 2 of 2: Your business');
    expect(toast()).toBeNull();
  });
});

describe('onboarding step 2', () => {
  it('Finish is ready for a complete craft', async () => {
    await openStep2();
    expect(finishButton().getAttribute('aria-disabled')).toBeNull();
  });
  it.each([
    ['no brand name', { brandName: '  ' }, 'Enter your brand name.'],
    ['no description', { description: '' }, 'Enter a short description.'],
    ['no city picked', { city: null }, 'Pick your city from the list.'],
    ['neither Instagram nor a website', { instagram: '', website: '', contactMethods: ['phone'] as Craft['contactMethods'] }, 'Add an Instagram handle or a website. One is enough.'],
    ['no way to reach them chosen', { contactMethods: [] as Craft['contactMethods'] }, 'Choose at least one way for customers to reach you.'],
    ['Instagram chosen as a contact method but empty', { instagram: '', website: 'https://meera.example', contactMethods: ['instagram'] as Craft['contactMethods'] }, 'Add your Instagram handle.'],
    ['Website chosen as a contact method but empty', { website: '', contactMethods: ['website'] as Craft['contactMethods'] }, 'Add your website.'],
    ['WhatsApp chosen with its own number empty', { sameAsMobile: false, whatsapp: '', contactMethods: ['whatsapp'] as Craft['contactMethods'] }, 'Enter a valid WhatsApp number.'],
  ])('Finish looks disabled with %s, and clicking it says what is missing', async (_label, over, message) => {
    await openStep2(over);
    expect(finishButton().getAttribute('aria-disabled')).toBe('true');
    expect(finishButton().className).toContain('is-disabled');
    expect(finishButton().disabled).toBe(false);
    fireEvent.click(finishButton());
    expect(toast()!.className).toContain('error');
    expect(toast()!.textContent).toContain(message);
    expect(screen.queryByRole('dialog')).toBeNull(); // nothing is submitted, no confirmation opens
  });
  it('a filled but wrong field gives one red toast with its message, the red border and focus, and nothing inline', async () => {
    await openStep2({ instagram: '', website: 'not a url', contactMethods: ['website'] });
    expect(finishButton().getAttribute('aria-disabled')).toBeNull(); // everything is filled: only the format is wrong
    fireEvent.click(finishButton());
    expect(toast()!.className).toContain('error');
    expect(toast()!.textContent).toContain('Enter a website starting with http:// or https://.');
    const site = screen.getByRole('textbox', { name: 'Website' }) as HTMLInputElement;
    expect(site.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(site);
    expect(inlineErrors()).toHaveLength(0);
  });
  it('with several wrong fields only the first one, in page order, is in the toast', async () => {
    await openStep2({ instagram: 'a b', website: 'not a url', contactMethods: ['instagram', 'website'] });
    fireEvent.click(finishButton());
    expect(document.querySelectorAll('.rr-toast')).toHaveLength(1);
    expect(toast()!.textContent).toContain('Enter a valid Instagram handle.');
    expect(toast()!.textContent).not.toContain('http://');
    expect((screen.getByRole('textbox', { name: 'Instagram' }) as HTMLInputElement).getAttribute('aria-invalid')).toBe('true');
    expect((screen.getByRole('textbox', { name: 'Website' }) as HTMLInputElement).getAttribute('aria-invalid')).toBe('true'); // every wrong field keeps its border
  });
  it('the toast closes itself after a few seconds and has a close button', async () => {
    await openStep2({ instagram: '', website: 'not a url', contactMethods: ['website'] });
    vi.useFakeTimers(); // after the form is open: the timer that closes the toast is set by the click below
    try {
      fireEvent.click(finishButton());
      expect(toast()).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Dismiss message' })).toBeTruthy();
      await act(async () => { await vi.advanceTimersByTimeAsync(4900); });
      expect(toast()).toBeTruthy(); // an error stays longer than the 3 seconds of a success
      await act(async () => { await vi.advanceTimersByTimeAsync(300); });
      expect(toast()).toBeNull();
    } finally { vi.useRealTimers(); }
  });
  it('a server rejection is one red toast with the first field message, and nothing inline', async () => {
    await openStep2();
    onboardingResponse = () => ({ ok: false, status: 422, json: () => Promise.resolve({ errors: { description: 'A short description must be 200 characters or fewer.', brandName: 'Enter your brand name.' } }) } as Response);
    fireEvent.click(finishButton());
    fireEvent.click(await screen.findByRole('button', { name: 'Got it, finish' }));
    await waitFor(() => expect(toast()).toBeTruthy());
    expect(toast()!.textContent).toContain('Enter your brand name.'); // brand name comes before the description on the page
    expect(document.querySelectorAll('.rr-toast')).toHaveLength(1);
    expect(inlineErrors()).toHaveLength(0);
  });
  it('a failed request or a busy server is a red toast too, not a banner', async () => {
    await openStep2();
    onboardingResponse = () => ({ ok: false, status: 429, json: () => Promise.resolve({}) } as Response);
    fireEvent.click(finishButton());
    fireEvent.click(await screen.findByRole('button', { name: 'Got it, finish' }));
    await waitFor(() => expect(toast()?.textContent).toContain('Too many attempts. Please wait a minute and try again.'));
    expect(toast()!.className).toContain('error');
    expect(document.querySelector('.onboard-banner')).toBeNull();
  });
  it('a logo that cannot be used is a red toast, not text under the upload button', async () => {
    await openStep2();
    const file = new File(['x'], 'logo.gif', { type: 'image/gif' });
    fireEvent.change(document.querySelector('input[name="logo"]') as HTMLInputElement, { target: { files: [file] } });
    await waitFor(() => expect(toast()).toBeTruthy());
    expect(toast()!.className).toContain('error');
    expect(document.getElementById('err-logo-upload')).toBeNull();
  });
});
