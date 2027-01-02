// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EmailChange } from '@/components/EmailChange';

const fetchMock = vi.fn();
const reply = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('EmailChange', () => {
  it('asks for the code as before', async () => {
    fetchMock.mockResolvedValue(reply({ sentTo: 'new@x.co' }));
    render(<EmailChange kind="public" onSaved={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/new public email/i), { target: { value: 'new@x.co' } });
    fireEvent.click(screen.getByRole('button', { name: /send code/i }));
    expect(await screen.findByText(/we sent a 6-digit code to new@x.co/i)).toBeTruthy();
  });
  it('saves at once, with no code step, when the server says the address is the account\'s own', async () => {
    const profile = { publicEmail: 'me@x.co' };
    fetchMock.mockResolvedValue(reply({ sentTo: 'me@x.co', profile }));
    const onSaved = vi.fn();
    render(<EmailChange kind="public" onSaved={onSaved} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/new public email/i), { target: { value: 'me@x.co' } });
    fireEvent.click(screen.getByRole('button', { name: /send code/i }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(profile));
    expect(screen.queryByLabelText('Code')).toBeNull(); // no code step
  });
});
