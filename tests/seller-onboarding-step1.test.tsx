// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

const signInMock = vi.hoisted(() => vi.fn());
vi.mock('next-auth/react', () => ({ signIn: signInMock }));
import { SellerWelcome } from '@/components/SellerWelcome';
import { SellerOnboarding } from '@/components/SellerOnboarding';

const props = { initialName: 'Chai Maker', initialEmail: 'c@x.co', postsUrl: '/dashboard/posts', postsUrlNew: '/dashboard/posts?new=1' };

beforeEach(() => { signInMock.mockReset(); sessionStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('seller welcome', () => {
  it('welcome button calls signIn with callbackUrl /sell', () => {
    render(<SellerWelcome />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
    expect(signInMock).toHaveBeenCalledWith('google', { callbackUrl: '/sell' });
  });
});

describe('onboarding step 1', () => {
  it('step 1 shows prefilled name and read-only email', () => {
    render(<SellerOnboarding {...props} />);
    expect(screen.getByText('Step 1 of 2: You')).toBeTruthy();
    expect((screen.getByLabelText('Full name') as HTMLInputElement).value).toBe('Chai Maker');
    const email = screen.getByLabelText(/Email address/) as HTMLInputElement;
    expect(email.value).toBe('c@x.co');
    expect(email.readOnly).toBe(true);
    const verified = screen.getByText('Verified by Google');
    const tick = verified.querySelector('svg');
    expect(tick?.getAttribute('aria-hidden')).toBe('true'); // decorative: the words already say it
    expect(verified.firstElementChild).toBe(tick); // the tick comes first
  });
  it('every mandatory field on step 1 is marked required, so each label gets the red asterisk: name, the read-only email and the mobile number', () => {
    render(<SellerOnboarding {...props} />);
    const name = screen.getByLabelText('Full name') as HTMLInputElement;
    const email = screen.getByLabelText(/Email address/) as HTMLInputElement;
    const mobile = screen.getByLabelText(/Mobile number/) as HTMLInputElement;
    for (const input of [name, email, mobile]) {
      expect(input.required).toBe(true);
      expect(input.closest('label')?.querySelector(':scope > .lbl')).toBeTruthy(); // the label text the asterisk hangs on
    }
    expect(email.readOnly).toBe(true); // required does not make the pre-filled email editable
  });
  it('a blank name keeps Continue disabled', () => {
    render(<SellerOnboarding {...props} initialName="" />);
    fireEvent.change(screen.getByLabelText(/Mobile number/), { target: { value: '9876543210' } });
    const cont = screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement;
    expect(cont.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(cont);
    expect(screen.getByText('Step 1 of 2: You')).toBeTruthy();
  });
  it('a name that is filled but wrong shows its error in the toast, aria-invalid and focus; fixing it clears both', () => {
    render(<SellerOnboarding {...props} initialName="" />);
    const input = screen.getByLabelText('Full name');
    fireEvent.change(input, { target: { value: 'a'.repeat(101) } });
    fireEvent.change(screen.getByLabelText(/Mobile number/), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.querySelectorAll('.rr-toast')).toHaveLength(1);
    expect(document.querySelector('.rr-toast > span')?.textContent).toMatch(/full name/i);
    expect(document.querySelectorAll('.field-error')).toHaveLength(0);
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: 'Asha' } });
    expect(input.getAttribute('aria-invalid')).toBeNull();
    expect(document.querySelector('.rr-toast')).toBeNull();
  });
  it('short mobile shows "Enter a 10-digit mobile number."', () => {
    render(<SellerOnboarding {...props} />);
    fireEvent.change(screen.getByLabelText(/Mobile number/), { target: { value: '12345' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Enter a 10-digit mobile number.')).toBeTruthy();
    expect(screen.getByLabelText(/Mobile number/).getAttribute('aria-invalid')).toBe('true');
  });
  it('valid step 1 advances to step 2', () => {
    render(<SellerOnboarding {...props} />);
    fireEvent.change(screen.getByLabelText(/Mobile number/), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText(/Step 2 of 2/)).toBeTruthy();
  });
  it('refreshing restores draft from sessionStorage', async () => {
    const first = render(<SellerOnboarding {...props} />);
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Edited Name' } });
    fireEvent.change(screen.getByLabelText(/Mobile number/), { target: { value: '9876543210' } });
    first.unmount();
    render(<SellerOnboarding {...props} />);
    await waitFor(() => expect((screen.getByLabelText('Full name') as HTMLInputElement).value).toBe('Edited Name'));
    expect((screen.getByLabelText(/Mobile number/) as HTMLInputElement).value).toBe('9876543210');
  });
  it('draft survives a remount inside StrictMode', async () => {
    const first = render(<React.StrictMode><SellerOnboarding {...props} /></React.StrictMode>);
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Strict Name' } });
    first.unmount();
    render(<React.StrictMode><SellerOnboarding {...props} /></React.StrictMode>);
    await waitFor(() => expect((screen.getByLabelText('Full name') as HTMLInputElement).value).toBe('Strict Name'));
  });
  it('a draft is not applied over what the user already typed', async () => {
    sessionStorage.setItem('craftofy.onboarding', JSON.stringify({ email: 'c@x.co', step: 1, fullName: 'Old', mobile: '9999999999' }));
    const getItem = Storage.prototype.getItem;
    // The user types at the moment the restore effect reads storage. Read the stored draft first (typing re-saves the draft).
    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, k: string) {
      const stored = getItem.call(this, k);
      fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Typed' } });
      return stored;
    });
    render(<SellerOnboarding {...props} />);
    await waitFor(() => expect(getItemSpy).toHaveBeenCalled());
    expect((screen.getByLabelText('Full name') as HTMLInputElement).value).toBe('Typed');
    expect((screen.getByLabelText(/Mobile number/) as HTMLInputElement).value).toBe('');
  });
  it('ignores a draft saved for a different email', async () => {
    sessionStorage.setItem('craftofy.onboarding', JSON.stringify({ email: 'other@x.co', step: 2, fullName: 'Someone Else', mobile: '9876543210' }));
    render(<SellerOnboarding {...props} />);
    await waitFor(() => expect(sessionStorage.getItem('craftofy.onboarding')).toBeTruthy());
    expect((screen.getByLabelText('Full name') as HTMLInputElement).value).toBe('Chai Maker');
    expect(screen.getByText('Step 1 of 2: You')).toBeTruthy();
  });
  it('works when sessionStorage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    render(<SellerOnboarding {...props} />);
    fireEvent.change(screen.getByLabelText(/Mobile number/), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText(/Step 2 of 2/)).toBeTruthy();
  });
});
