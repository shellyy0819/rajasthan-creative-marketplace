// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MailDraftDialog } from '@/components/MailDraftDialog';
import { replyTemplates } from '@/lib/mail-drafts';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const { templates, initial } = replyTemplates({ firstName: 'Maya', title: 'Lac Craft', kind: 'next' });
const draft = (over: Partial<Parameters<typeof MailDraftDialog>[0]> = {}) =>
  render(<MailDraftDialog open onClose={() => {}} title="Reply to Maya" to="maya@example.com" subject="Re: Lac Craft" templates={templates} initialTemplate={initial} {...over} />);
const href = () => (screen.getByRole('link', { name: /open in my email app/i }) as HTMLAnchorElement).getAttribute('href')!;

describe('MailDraftDialog', () => {
  it('shows the title, the note and a mailto link; sends nothing itself', () => {
    const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
    draft();
    expect(screen.getByRole('heading', { name: 'Reply to Maya' })).toBeTruthy();
    expect(screen.getByText(/Craftofy does not send it for you/)).toBeTruthy();
    expect(href().startsWith('mailto:maya@example.com?subject=')).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('shows a chip for each of two templates, the starting one pressed, and switching changes the message', () => {
    draft();
    const noDate = screen.getByRole('button', { name: /no date yet/i }), withDate = screen.getByRole('button', { name: /new date/i });
    expect(noDate.getAttribute('aria-pressed')).toBe('true');
    expect(withDate.getAttribute('aria-pressed')).toBe('false');
    expect((screen.getByLabelText(/message/i) as HTMLTextAreaElement).value).toContain("I don't have a new date yet");
    fireEvent.click(withDate);
    expect((screen.getByLabelText(/message/i) as HTMLTextAreaElement).value).toContain('[date] at [place]');
    expect(withDate.getAttribute('aria-pressed')).toBe('true');
  });
  it('shows no chips with one template', () => {
    draft({ templates: [templates[0]], initialTemplate: 'date' });
    expect(screen.queryByRole('button', { name: /new date/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /no date yet/i })).toBeNull();
  });
  it('builds the link from what was edited', () => {
    draft();
    fireEvent.change(screen.getByLabelText(/subject/i), { target: { value: 'Another run?' } });
    fireEvent.change(screen.getByLabelText(/message/i), { target: { value: 'Hello & welcome' } });
    expect(href()).toContain('subject=Another%20run%3F');
    expect(href()).toContain('&body=Hello%20%26%20welcome');
  });
  it('shows a known address read-only and lets an unknown one be typed', () => {
    const { unmount } = draft();
    expect((screen.getByLabelText(/^to/i) as HTMLInputElement).readOnly).toBe(true);
    unmount();
    draft({ to: '', toEditable: true });
    const to = screen.getByLabelText(/^to/i) as HTMLInputElement;
    expect(to.readOnly).toBe(false);
    fireEvent.change(to, { target: { value: 'host@studio.co' } });
    expect(href().startsWith('mailto:host@studio.co?')).toBe(true);
  });
  it('copies the subject and message and says so', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    draft();
    fireEvent.click(screen.getByRole('button', { name: /copy text/i }));
    await waitFor(() => expect(screen.getByText('Copied')).toBeTruthy());
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Re: Lac Craft'));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Hi Maya,'));
  });
  it('the close button calls onClose', () => {
    const onClose = vi.fn();
    draft({ onClose });
    fireEvent.click(screen.getByRole('button', { name: /close/i }));
    expect(onClose).toHaveBeenCalled();
  });
  it('starts again from the first text each time it opens', () => {
    const { rerender } = draft();
    fireEvent.change(screen.getByLabelText(/message/i), { target: { value: 'edited' } });
    rerender(<MailDraftDialog open={false} onClose={() => {}} title="Reply to Maya" to="maya@example.com" subject="Re: Lac Craft" templates={templates} initialTemplate={initial} />);
    rerender(<MailDraftDialog open onClose={() => {}} title="Reply to Maya" to="maya@example.com" subject="Re: Lac Craft" templates={templates} initialTemplate={initial} />);
    expect((screen.getByLabelText(/message/i) as HTMLTextAreaElement).value).toContain("I don't have a new date yet");
  });
});
