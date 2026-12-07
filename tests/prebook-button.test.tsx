// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const gaPreBook = vi.fn();
vi.mock('@/lib/ga-events', () => ({ gaPreBook: (...a: unknown[]) => gaPreBook(...a) }));
import { PreBookButton } from '@/components/PreBookButton';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new Event('close')); };
});
let fetchMock: ReturnType<typeof vi.fn>;
const reply = (status: number, body: unknown) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });
beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock); gaPreBook.mockClear(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const dlg = () => document.querySelector('dialog')!;
const open = () => { render(<PreBookButton workshopId="w7" />); fireEvent.click(screen.getByRole('button', { name: 'Pre-book the next one' })); };
const fill = () => {
  fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: 'Maya Sharma' } });
  fireEvent.change(screen.getByLabelText(/^email/i), { target: { value: 'maya@example.com' } });
};
const goToCode = async () => {
  fetchMock.mockReturnValueOnce(reply(201, { ok: true, id: 'r1', needsCode: true }));
  open(); fill();
  fireEvent.submit(dlg().querySelector('form')!);
  await screen.findByText(/we sent a 6-digit code to maya@example.com/i);
};

describe('PreBookButton: the form', () => {
  it('opens a dialog with the two choices (Run it again selected), the phone hint, a hidden honeypot and the code line', () => {
    open();
    expect(dlg().hasAttribute('open')).toBe(true);
    expect(screen.getByRole('button', { name: /run it again/i }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /when is the next one/i }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('Only Craftofy sees this. It is never sent to the host.')).toBeTruthy();
    expect(screen.getByText(/Nothing is reserved yet/)).toBeTruthy();
    expect(screen.getByText(/6-digit code to confirm your address/)).toBeTruthy();
    const hp = dlg().querySelector('input[name="companyWebsite"]') as HTMLInputElement;
    expect(hp.closest('.hp-field')?.getAttribute('aria-hidden')).toBe('true');
    expect(hp.tabIndex).toBe(-1);
    expect(gaPreBook).toHaveBeenCalledWith('open', expect.objectContaining({ workshopId: 'w7' }));
  });
  it('the fields start empty and the phone uses the shared pattern', () => {
    open();
    expect((screen.getByLabelText(/your name/i) as HTMLInputElement).value).toBe('');
    const phone = screen.getByLabelText(/phone/i) as HTMLInputElement;
    expect(phone.required).toBe(false);
    expect(phone.pattern).toBeTruthy();
  });
  it('Continue posts the details, with no phone when it is empty, and moves to the code step', async () => {
    await goToCode();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/repeat-requests');
    expect(JSON.parse(init.body)).toEqual({ workshopId: 'w7', kind: 'again', name: 'Maya Sharma', email: 'maya@example.com', companyWebsite: '' });
    expect(gaPreBook).toHaveBeenCalledWith('send', { workshopId: 'w7', kind: 'again' });
  });
  it('a server message shows inline and the form stays', async () => {
    fetchMock.mockReturnValueOnce(reply(400, { error: 'phone must be a valid phone number.' }));
    open(); fill();
    fireEvent.submit(dlg().querySelector('form')!);
    expect((await screen.findByRole('alert')).textContent).toBe('phone must be a valid phone number.');
    expect(screen.getByLabelText(/your name/i)).toBeTruthy();
  });
  it('a failure the visitor cannot fix says to mail us', async () => {
    fetchMock.mockReturnValueOnce(reply(500, { error: 'boom' }));
    open(); fill();
    fireEvent.submit(dlg().querySelector('form')!);
    expect((await screen.findByRole('alert')).textContent).toMatch(/Something went wrong\. Please mail us at /);
  });
  it('an already-confirmed request goes straight to "Request sent"', async () => {
    fetchMock.mockReturnValueOnce(reply(201, { ok: true, id: 'r1', needsCode: false }));
    open(); fill();
    fireEvent.submit(dlg().querySelector('form')!);
    expect(await screen.findByRole('heading', { name: 'Request sent' })).toBeTruthy();
  });
});

describe('PreBookButton: confirm your email', () => {
  it('shows a Back control that returns to the form with every value kept', async () => {
    await goToCode();
    fireEvent.click(screen.getByRole('button', { name: /back/i }));
    expect((screen.getByLabelText(/your name/i) as HTMLInputElement).value).toBe('Maya Sharma');
    expect((screen.getByLabelText(/^email/i) as HTMLInputElement).value).toBe('maya@example.com');
  });
  it('confirming posts the code and shows "Request sent" with the reply line', async () => {
    await goToCode();
    fetchMock.mockReturnValueOnce(reply(200, { ok: true }));
    fireEvent.change(screen.getByLabelText(/6-digit code/i), { target: { value: '123456' } });
    fireEvent.submit(screen.getByLabelText(/6-digit code/i).closest('form')!);
    expect(await screen.findByRole('heading', { name: 'Request sent' })).toBeTruthy();
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ id: 'r1', code: '123456' });
    expect(screen.getByText('We’ve asked the host to run this workshop again.')).toBeTruthy();
    expect(screen.getByText('The host can reply to maya@example.com.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'See upcoming workshops' }).getAttribute('href')).toBe('/workshops');
    expect(gaPreBook).toHaveBeenCalledWith('confirm', { workshopId: 'w7', kind: 'again' });
  });
  it('a wrong code shows the server message and stays on the step', async () => {
    await goToCode();
    fetchMock.mockReturnValueOnce(reply(400, { error: 'That code is not right. Check the email and try again.' }));
    fireEvent.change(screen.getByLabelText(/6-digit code/i), { target: { value: '000000' } });
    fireEvent.submit(screen.getByLabelText(/6-digit code/i).closest('form')!);
    expect((await screen.findByRole('alert')).textContent).toMatch(/not right/);
  });
  it('Resend code is disabled with a countdown, then asks for a new code', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await goToCode();
    const resend = screen.getByRole('button', { name: /resend code in 60s/i }) as HTMLButtonElement;
    expect(resend.disabled).toBe(true);
    for (let i = 0; i < 60; i++) await act(async () => { await vi.advanceTimersByTimeAsync(1000); }); // one tick at a time: each tick schedules the next
    fetchMock.mockReturnValueOnce(reply(200, { ok: true }));
    fireEvent.click(await screen.findByRole('button', { name: 'Resend code' }));
    await waitFor(() => expect(fetchMock.mock.calls[1][0]).toBe('/api/repeat-requests/resend'));
    expect(await screen.findByText(/We sent a new code to maya@example.com/)).toBeTruthy();
  });
  it('choosing "When is the next one?" is what is sent and what the confirmation says', async () => {
    fetchMock.mockReturnValueOnce(reply(201, { ok: true, id: 'r1', needsCode: true })).mockReturnValueOnce(reply(200, { ok: true }));
    open(); fill();
    fireEvent.click(screen.getByRole('button', { name: /when is the next one/i }));
    fireEvent.submit(dlg().querySelector('form')!);
    await screen.findByText(/we sent a 6-digit code/i);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).kind).toBe('next');
    fireEvent.change(screen.getByLabelText(/6-digit code/i), { target: { value: '123456' } });
    fireEvent.submit(screen.getByLabelText(/6-digit code/i).closest('form')!);
    expect(await screen.findByText('We’ve asked the host when the next one is.')).toBeTruthy();
  });
});

describe('PreBookButton: wording and errors', () => {
  it('shows the retry message when the code email could not be sent (503), not the "mail us" fallback', async () => {
    fetchMock.mockReturnValueOnce(reply(503, { error: 'We could not send the code right now. Please try again in a few minutes.' }));
    open(); fill();
    fireEvent.submit(dlg().querySelector('form')!);
    expect((await screen.findByRole('alert')).textContent).toBe('We could not send the code right now. Please try again in a few minutes.');
  });
  it('uses the configured contact address in the fallback message', async () => {
    fetchMock.mockReturnValueOnce(reply(500, {}));
    render(<PreBookButton workshopId="w7" contactEmail="team@craftofy.test" />);
    fireEvent.click(screen.getByRole('button', { name: 'Pre-book the next one' })); fill();
    fireEvent.submit(dlg().querySelector('form')!);
    expect((await screen.findByRole('alert')).textContent).toContain('team@craftofy.test');
  });
  it('says "class" for an online class', async () => {
    fetchMock.mockReturnValueOnce(reply(201, { ok: true, id: 'r1', needsCode: false }));
    render(<PreBookButton workshopId="w4" noun="class" />);
    fireEvent.click(screen.getByRole('button', { name: 'Pre-book the next one' })); fill();
    fireEvent.submit(dlg().querySelector('form')!);
    expect(await screen.findByText('We’ve asked the host to run this class again.')).toBeTruthy();
  });
});

describe('PreBookButton: analytics placement', () => {
  it('reports "bar" at 900px and below and "hero" above, matching where EndedActions puts the controls', () => {
    const queries: string[] = [];
    vi.stubGlobal('matchMedia', (q: string) => { queries.push(q); return { matches: true }; });
    open();
    expect(queries).toEqual(['(max-width: 900px)']);
    expect(gaPreBook).toHaveBeenCalledWith('open', { workshopId: 'w7', placement: 'bar' });
  });
});
