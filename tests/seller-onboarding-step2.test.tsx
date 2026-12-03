// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { SellerOnboarding } from '@/components/SellerOnboarding';
import type { Craft } from '@/components/onboarding/StepCraft';

const props = { initialName: 'Chai Maker', initialEmail: 'c@x.co', postsUrl: '/dashboard/posts', postsUrlNew: '/dashboard/posts?new=1' };
const LOGO = 'https://cdn.example/logos/u1/a.png';
const valid: Craft = {
  brandName: 'Meera Pottery', category: 'Pottery', newCategory: '', description: 'Hand-thrown mugs.', city: { ref: 'REF-KOTA', label: 'Kota, Rajasthan', state: 'Rajasthan' },
  instagram: '@meerapottery', website: '', logoUrl: LOGO, contactMethods: ['instagram'], sameAsMobile: true, whatsapp: '',
};
const KOTA = [{ label: 'Kota, Rajasthan', name: 'Kota', state: 'Rajasthan', ref: 'REF-KOTA' }];

const onSubmit = vi.fn(); // receives the body of every POST /api/onboarding
beforeEach(() => {
  onSubmit.mockReset();
  sessionStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: unknown) => {
    if (url === '/api/categories') return { ok: true, status: 200, json: () => Promise.resolve(['Pottery', 'Textiles']) } as Response;
    if (url.startsWith('/api/places')) return { ok: true, status: 200, json: () => Promise.resolve(KOTA) } as Response;
    if (url === '/api/uploads/seller-logo') return { ok: false, status: 500, json: () => Promise.resolve({}) } as Response;
    if (url === '/api/onboarding') { onSubmit(JSON.parse((init as RequestInit).body as string)); return { ok: true, status: 200, json: () => Promise.resolve({ status: 'ok' }) } as Response; }
    return { ok: false, status: 404, json: () => Promise.resolve({}) } as Response;
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

/** Opens step 2 with a saved draft (the same path a refresh takes), overriding fields of an otherwise valid craft. */
async function openStep2(over: Partial<Craft> = {}) {
  sessionStorage.setItem('craftofy.onboarding', JSON.stringify({ email: 'c@x.co', step: 2, fullName: 'Chai Maker', mobile: '9876543210', craft: { ...valid, ...over } }));
  render(<SellerOnboarding {...props} />);
  await screen.findByText('Step 2 of 2: Your business');
  await waitFor(() => expect(screen.getByRole('option', { name: 'Textiles' })).toBeTruthy());
  return onSubmit;
}
// Finish opens the draft-review notice when Step 2 is valid (see seller-onboarding-notice.test.tsx); confirm it to reach the submit.
const finish = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Finish and add my first product' }));
  const ok = screen.queryByRole('button', { name: 'Got it, finish' });
  if (ok) fireEvent.click(ok);
};
const finishButton = () => screen.getByRole('button', { name: 'Finish and add my first product' }) as HTMLButtonElement;
/** Every message is one toast at a time: its words (without the close button). */
const toastMessage = () => document.querySelector('.rr-toast > span')?.textContent ?? null;
/** Nothing is written under the fields or in a banner any more. */
const inlineErrors = () => document.querySelectorAll('.field-error, .onboard-banner');
/** A filled but wrong field: one red toast with its message, the red border, and nothing inline. */
function expectToastFor(control: HTMLElement, message: string | RegExp) {
  expect(document.querySelectorAll('.rr-toast')).toHaveLength(1);
  expect(document.querySelector('.rr-toast')!.className).toContain('error');
  if (typeof message === 'string') expect(toastMessage()).toBe(message);
  else expect(toastMessage()).toMatch(message);
  expect(control.getAttribute('aria-invalid')).toBe('true');
  expect(inlineErrors()).toHaveLength(0);
}

describe('onboarding step 2 errors', () => {
  it('a valid craft submits the payload and no error shows', async () => {
    await openStep2();
    finish();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({
      fullName: 'Chai Maker', mobile: '9876543210', brandName: 'Meera Pottery', category: 'Pottery', description: 'Hand-thrown mugs.',
      cityRef: 'REF-KOTA', instagram: 'meerapottery', logoUrl: LOGO, contactMethods: ['instagram'],
    }));
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('a blank brand name keeps Finish disabled; a filled but wrong one shows its error in the toast and focuses it', async () => {
    await openStep2({ brandName: '  ' });
    expect(finishButton().getAttribute('aria-disabled')).toBe('true');
    const input = screen.getByLabelText('Business or brand name');
    fireEvent.change(input, { target: { value: 'a'.repeat(101) } });
    expect(finishButton().getAttribute('aria-disabled')).toBeNull();
    finish();
    expectToastFor(input, 'Your brand name must be 100 characters or fewer.');
    expect(document.activeElement).toBe(input);
    expect(onSubmit).not.toHaveBeenCalled();
  });
  it('missing category keeps Finish disabled until one is chosen', async () => {
    await openStep2({ category: '' });
    expect(finishButton().getAttribute('aria-disabled')).toBe('true');
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'Textiles' } });
    expect(finishButton().getAttribute('aria-disabled')).toBeNull();
  });
  it('description over 200 shows its error, counter 201 / 200', async () => {
    await openStep2({ description: 'a'.repeat(201) });
    expect(screen.getByText('201 / 200')).toBeTruthy();
    finish();
    const area = screen.getByLabelText('Short description');
    expectToastFor(area, 'A short description must be 200 characters or fewer.');
    expect(document.activeElement).toBe(area);
    expect(onSubmit).not.toHaveBeenCalled();
  });
  it('city not picked: Finish looks disabled, typed text does not count, and clicking says to pick the city from the list', async () => {
    await openStep2({ city: null });
    expect(finishButton().getAttribute('aria-disabled')).toBe('true');
    const city = screen.getByLabelText('City');
    fireEvent.change(city, { target: { value: 'Kota' } });
    expect(finishButton().getAttribute('aria-disabled')).toBe('true'); // typing a name is not picking it
    finish();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(toastMessage()).toBe('Pick your city from the list.');
    expect((city as HTMLInputElement).getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(city);
  });
  it('neither instagram nor website keeps Finish disabled; the server\'s combined error is one toast that says one is enough', async () => {
    await openStep2({ instagram: '', website: '', contactMethods: ['phone'] });
    expect(finishButton().getAttribute('aria-disabled')).toBe('true');
    cleanup();
    await openStep2({ contactMethods: ['phone'] });
    fetchMock422({ instagram: 'Add an Instagram handle or a website.' });
    finish();
    await waitFor(() => expect(toastMessage()).toBe('Add an Instagram handle or a website. One is enough.'));
    expectToastFor(screen.getByRole('textbox', { name: 'Instagram' }), 'Add an Instagram handle or a website. One is enough.');
  });
  it.each([['Instagram', '@meera'], ['Website', 'https://meera.example']])('the combined (server) error is said once, in the toast; the "Add at least one." hint stays; both fields get the red border; fixing %s clears both', async (field, typed) => {
    await openStep2({ contactMethods: ['phone'] });
    fetchMock422({ instagram: 'Add an Instagram handle or a website.' });
    finish();
    const message = 'Add an Instagram handle or a website. One is enough.';
    await waitFor(() => expect(toastMessage()).toBe(message));
    const insta = screen.getByRole('textbox', { name: 'Instagram' }) as HTMLInputElement;
    const site = screen.getByRole('textbox', { name: 'Website' }) as HTMLInputElement;
    const heading = screen.getByRole('heading', { name: 'Where can people see your work?' });
    expect(heading.nextElementSibling?.textContent).toBe('Add at least one.'); // the hint is no longer replaced
    expect(screen.getAllByText(message)).toHaveLength(1); // only in the toast
    expect(inlineErrors()).toHaveLength(0);
    for (const input of [insta, site]) expect(input.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(field === 'Instagram' ? insta : site, { target: { value: typed } });
    expect(insta.getAttribute('aria-invalid')).toBeNull();
    expect(site.getAttribute('aria-invalid')).toBeNull();
    expect(heading.nextElementSibling?.textContent).toBe('Add at least one.');
  });
  it('a missing website the seller chose as a contact method keeps Finish disabled; the server\'s "Add your website." marks only the Website field', async () => {
    await openStep2({ instagram: '', website: '', contactMethods: ['website'] });
    expect(finishButton().getAttribute('aria-disabled')).toBe('true');
    cleanup();
    await openStep2({ website: 'https://meera.example', contactMethods: ['website'] });
    fetchMock422({ website: 'Add your website.' });
    finish();
    const site = screen.getByRole('textbox', { name: 'Website' }) as HTMLInputElement;
    await waitFor(() => expect(site.getAttribute('aria-invalid')).toBe('true'));
    expectToastFor(site, 'Add your website.');
    expect((screen.getByRole('textbox', { name: 'Instagram' }) as HTMLInputElement).getAttribute('aria-invalid')).toBeNull();
  });
  it('logo is optional: no marker, no error, and Finish submits without a logoUrl', async () => {
    await openStep2({ logoUrl: '' });
    expect(screen.getByRole('heading', { name: 'Logo or profile photo (optional)' })).toBeTruthy();
    finish();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('logoUrl');
    expect(screen.queryByText('Upload your logo.')).toBeNull();
  });
  it('a failed logo upload does not block Finish, which submits without a logo', async () => {
    await openStep2({ logoUrl: '' });
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 500, height: 500, close: () => {} })));
    const f = new File(['x'], 'logo.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Upload photo'), { target: { files: [f] } });
    expect(await screen.findByText('The photo could not be uploaded.')).toBeTruthy();
    // the error shows one render before the form learns the upload ended, so wait until Finish is usable
    await waitFor(() => expect((screen.getByRole('button', { name: 'Finish and add my first product' }) as HTMLButtonElement).disabled).toBe(false));
    finish();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('logoUrl');
  });
  it('an upload in progress still blocks Finish', async () => {
    await openStep2({ logoUrl: '' });
    vi.stubGlobal('createImageBitmap', vi.fn(() => new Promise(() => {}))); // the check never ends
    fireEvent.change(screen.getByLabelText('Upload photo'), { target: { files: [new File(['x'], 'logo.png', { type: 'image/png' })] } });
    await screen.findByText('Uploading…');
    finish();
    expect(onSubmit).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Finish and add my first product' }) as HTMLButtonElement).disabled).toBe(true);
  });
  it('invalid WhatsApp number shows its error', async () => {
    await openStep2({ contactMethods: ['whatsapp'], sameAsMobile: false, whatsapp: '12345' });
    finish();
    const wa = screen.getByLabelText(/WhatsApp number/);
    expectToastFor(wa, 'Enter a valid WhatsApp number.');
    expect(document.activeElement).toBe(wa);
    expect(onSubmit).not.toHaveBeenCalled();
  });
  it('errors clear as each field is fixed, and the first invalid field gets focus', async () => {
    await openStep2({ brandName: 'a'.repeat(101), description: 'a'.repeat(201) });
    finish();
    const brand = screen.getByLabelText('Business or brand name');
    expect(document.activeElement).toBe(brand);
    expectToastFor(brand, 'Your brand name must be 100 characters or fewer.'); // the first in page order
    expect(screen.getByLabelText('Short description').getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(brand, { target: { value: 'Meera' } });
    expect(brand.getAttribute('aria-invalid')).toBeNull();
    expect(screen.getByLabelText('Short description').getAttribute('aria-invalid')).toBe('true');
  });
});

describe('onboarding step 2 behaviour', () => {
  it('description counter updates', async () => {
    await openStep2({ description: '' });
    expect(screen.getByText('0 / 200')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Short description'), { target: { value: 'Clay bowls' } });
    expect(screen.getByText('10 / 200')).toBeTruthy();
  });
  it('same-as-mobile copies and locks WhatsApp', async () => {
    await openStep2({ contactMethods: ['whatsapp'], sameAsMobile: false, whatsapp: '' });
    const wa = screen.getByLabelText(/WhatsApp number/) as HTMLInputElement;
    expect(wa.readOnly).toBe(false);
    fireEvent.click(screen.getByLabelText('Same as my mobile number'));
    expect(wa.value).toBe('9876543210');
    expect(wa.readOnly).toBe(true);
    fireEvent.click(screen.getByLabelText('Same as my mobile number'));
    expect(wa.readOnly).toBe(false);
  });
  it('WhatsApp submits the mobile when same-as-mobile is on', async () => {
    await openStep2({ contactMethods: ['whatsapp'], sameAsMobile: true });
    finish();
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ whatsapp: '9876543210', contactMethods: ['whatsapp'] });
  });
  it('the ways customers can reach you are checkboxes in a group named by the question, and checking one shows its note', async () => {
    await openStep2({ contactMethods: [] });
    const group = screen.getByRole('group', { name: /How should customers reach you/ });
    const boxes = ['WhatsApp', 'Instagram', 'Website', 'Phone'].map(name => screen.getByRole('checkbox', { name }) as HTMLInputElement);
    for (const box of boxes) { expect(group.contains(box)).toBe(true); expect(box.checked).toBe(false); }
    expect(screen.queryByRole('button', { name: 'Phone' })).toBeNull(); // no longer toggle buttons
    const phone = boxes[3];
    fireEvent.click(phone);
    expect(phone.checked).toBe(true);
    expect(screen.getByText(/Phone uses your mobile number/)).toBeTruthy();
    fireEvent.click(phone);
    expect(phone.checked).toBe(false);
    expect(screen.queryByText(/Phone uses your mobile number/)).toBeNull();
  });
  it('picking a city fills the read-only state and submits its ref', async () => {
    await openStep2({ city: null });
    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Kota' } });
    fireEvent.mouseDown(await screen.findByRole('option', { name: 'Kota, Rajasthan' }, { timeout: 2000 }));
    const state = screen.getByLabelText('State') as HTMLInputElement;
    expect(state.value).toBe('Rajasthan');
    expect(state.readOnly).toBe(true);
    finish();
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ cityRef: 'REF-KOTA' });
  });
  it('edits are kept in the draft with the signed-in email', async () => {
    await openStep2();
    fireEvent.change(screen.getByLabelText('Business or brand name'), { target: { value: 'New Name' } });
    const saved = JSON.parse(sessionStorage.getItem('craftofy.onboarding')!);
    expect(saved).toMatchObject({ email: 'c@x.co', step: 2, craft: { brandName: 'New Name', logoUrl: LOGO } });
  });
  it('Back returns to step 1 with the craft kept', async () => {
    await openStep2();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('Step 1 of 2: You')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect((screen.getByLabelText('Business or brand name') as HTMLInputElement).value).toBe('Meera Pottery');
  });
});

describe('onboarding step 2 accessibility and drafts', () => {
  it('the counter is not a live region and only crossing 200 adds one status', async () => {
    await openStep2({ description: '' });
    const area = screen.getByLabelText('Short description');
    const counter = screen.getByTestId('description-counter');
    expect(counter.closest('[aria-live]')).toBeNull();
    const live = () => document.querySelectorAll('[aria-live], [role="status"], [role="alert"]');
    const before = live().length;
    fireEvent.change(area, { target: { value: 'a'.repeat(100) } });
    fireEvent.change(area, { target: { value: 'a'.repeat(200) } });
    expect(counter.textContent).toBe('200 / 200');
    expect(live().length).toBe(before);
    fireEvent.change(area, { target: { value: 'a'.repeat(201) } });
    expect(screen.getAllByRole('status').filter(e => /over 200/.test(e.textContent ?? ''))).toHaveLength(1);
    fireEvent.change(area, { target: { value: 'a'.repeat(205) } });
    expect(screen.getAllByRole('status').filter(e => /over 200/.test(e.textContent ?? ''))).toHaveLength(1);
    fireEvent.change(area, { target: { value: 'a'.repeat(150) } });
    expect(screen.queryByText(/is over 200/)).toBeNull();
  });
  it('a malformed stored draft renders the form normally', async () => {
    sessionStorage.setItem('craftofy.onboarding', JSON.stringify({
      email: 'c@x.co', step: 2, fullName: 'Chai Maker', mobile: '9876543210',
      craft: { brandName: 42, contactMethods: 'whatsapp', city: 'Kota', description: null, sameAsMobile: 'yes', website: { a: 1 } },
    }));
    render(<SellerOnboarding {...props} />);
    await screen.findByText('Step 2 of 2: Your business');
    expect((screen.getByLabelText('Business or brand name') as HTMLInputElement).value).toBe('');
    expect((screen.getByRole('checkbox', { name: 'Phone' }) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText('City') as HTMLInputElement).value).toBe('');
  });
});

/** The next POST /api/onboarding is rejected with these field errors (422). */
function fetchMock422(errors: Record<string, string>) {
  const prev = globalThis.fetch as unknown as (u: string, i?: unknown) => Promise<Response>;
  vi.stubGlobal('fetch', vi.fn(async (u: string, i?: unknown) =>
    u === '/api/onboarding' ? ({ ok: false, status: 422, json: () => Promise.resolve({ errors }) } as Response) : prev(u, i)));
}

describe('onboarding step 2: Other category', () => {
  const OTHER = 'Other (add a new category)';
  const pick = (v: string) => fireEvent.change(screen.getByLabelText('Category'), { target: { value: v } });
  const typed = () => screen.queryByLabelText('Your category') as HTMLInputElement | null;

  it('Other is the last option; choosing it reveals "Your category", focused, with its helper', async () => {
    await openStep2();
    const select = screen.getByLabelText('Category') as HTMLSelectElement;
    expect(select.options[select.options.length - 1].textContent).toBe(OTHER);
    expect(typed()).toBeNull();
    pick(select.options[select.options.length - 1].value);
    const input = typed()!;
    expect(input.required).toBe(true);
    expect(document.activeElement).toBe(input);
    expect(screen.getByText('Tell us what you make')).toBeTruthy();
  });
  it('picking a list category hides the input again but keeps the typed text in the draft', async () => {
    await openStep2({ category: '__other__', newCategory: 'Bamboo Craft' });
    expect(typed()!.value).toBe('Bamboo Craft');
    pick('Textiles');
    expect(typed()).toBeNull();
    const saved = JSON.parse(sessionStorage.getItem('craftofy.onboarding')!);
    expect(saved.craft).toMatchObject({ category: 'Textiles', newCategory: 'Bamboo Craft' });
    pick('__other__');
    expect(typed()!.value).toBe('Bamboo Craft');
  });
  it('a restored draft keeps Other selected and its text; focus is not stolen on restore', async () => {
    await openStep2({ category: '__other__', newCategory: 'Bamboo Craft' });
    expect((screen.getByLabelText('Category') as HTMLSelectElement).value).toBe('__other__');
    expect(typed()!.value).toBe('Bamboo Craft');
    expect(document.activeElement).not.toBe(typed());
  });
  it('empty Other keeps Finish disabled; the typed input is still described by its hint', async () => {
    await openStep2({ category: '__other__', newCategory: '  ' });
    expect(finishButton().getAttribute('aria-disabled')).toBe('true');
    finish();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(typed()!.getAttribute('aria-describedby')).toBe('hint-newCategory');
    fireEvent.change(typed()!, { target: { value: 'Bamboo Craft' } });
    expect(finishButton().getAttribute('aria-disabled')).toBeNull();
  });
  it('a name over 40 characters, or with a bad character, shows the rule error and does not submit', async () => {
    await openStep2({ category: '__other__', newCategory: 'a'.repeat(41) });
    finish();
    expectToastFor(typed()!, /2-40 characters/);
    expect(document.activeElement).toBe(typed());
    fireEvent.change(typed()!, { target: { value: '<b>x</b>' } });
    expect(typed()!.getAttribute('aria-invalid')).toBe('true'); // still wrong: the red border stays
    finish();
    expectToastFor(typed()!, /2-40 characters/);
    fireEvent.change(typed()!, { target: { value: 'Bamboo Craft' } });
    expect(typed()!.getAttribute('aria-invalid')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();
  });
  it('the payload carries the trimmed typed name', async () => {
    await openStep2({ category: '__other__', newCategory: '  Bamboo   Craft ' });
    finish();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].category).toBe('Bamboo Craft');
  });
  it('a name matching an existing category in another case submits the canonical spelling', async () => {
    await openStep2({ category: '__other__', newCategory: 'pOTTERY ' });
    finish();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].category).toBe('Pottery');
  });
  it('a server error on category is the toast and marks the typed input', async () => {
    await openStep2({ category: '__other__', newCategory: 'Bamboo Craft' });
    fetchMock422({ category: 'Category limit reached (100).' });
    finish();
    await waitFor(() => expect(toastMessage()).toBe('Category limit reached (100).'));
    expectToastFor(typed()!, 'Category limit reached (100).');
    await waitFor(() => expect(document.activeElement).toBe(typed())); // after a server reply the focus moves in an effect, a moment after the toast
  });
});
