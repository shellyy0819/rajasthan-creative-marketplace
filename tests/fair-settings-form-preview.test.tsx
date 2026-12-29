// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => undefined }) }));
import { FairSettingsForm } from '@/components/FairSettingsForm';
import { DEFAULT_MELA } from '@/lib/fair-mela';

const open = vi.fn();
beforeEach(() => { open.mockReset(); vi.stubGlobal('open', open); vi.stubGlobal('fetch', vi.fn()); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const opened = () => { const [url, target, features] = open.mock.calls.at(-1)!; return { u: new URL(url, 'https://www.example.com'), target, features }; };

describe('Exhibition settings: Preview', () => {
  it('opens the fair in a new tab with the values in the form, before anything is saved', () => {
    render(<FairSettingsForm initial={{ enabled: true, source: 'sample', mela: null }} fairUrl="https://www.example.com/fair" />);
    fireEvent.change(screen.getByLabelText(/^Makers shown/), { target: { value: 'real' } });
    fireEvent.change(screen.getByLabelText(/Show the Pushkar week/), { target: { value: 'on' } });
    fireEvent.change(screen.getByLabelText(/Preview which day/), { target: { value: 'purnima' } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    const { u, target, features } = opened();
    expect(u.origin + u.pathname).toBe('https://www.example.com/fair');
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ preview: '1', open: '1', source: 'real', mela: 'on', t0: DEFAULT_MELA.trade[0], p: DEFAULT_MELA.purnima, day: DEFAULT_MELA.purnima });
    expect(target).toBe('_blank'); expect(features).toBe('noopener');
    expect(fetch).not.toHaveBeenCalled();                 // previewing saves nothing
  });
  it('previews a closed fair and a fair without the Pushkar week', () => {
    render(<FairSettingsForm initial={{ enabled: true, source: 'sample', mela: DEFAULT_MELA }} />);
    fireEvent.change(screen.getByRole('combobox', { name: /^Exhibition/ }), { target: { value: 'closed' } });
    fireEvent.change(screen.getByLabelText(/Show the Pushkar week/), { target: { value: 'off' } });
    expect(screen.queryByLabelText(/Preview which day/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    const { u } = opened();
    expect(u.pathname).toBe('/fair');
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ preview: '1', open: '0', mela: 'off' });
    expect(u.searchParams.has('day')).toBe(false);
  });
  it('cannot preview Pushkar dates that are out of order (they cannot be saved either)', () => {
    render(<FairSettingsForm initial={{ enabled: true, source: 'sample', mela: DEFAULT_MELA }} />);
    fireEvent.change(screen.getByLabelText(/Livestock trading: last day/), { target: { value: '2027-01-01' } });
    expect((screen.getByRole('button', { name: 'Preview' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Show the Pushkar week/), { target: { value: 'off' } });
    expect((screen.getByRole('button', { name: 'Preview' }) as HTMLButtonElement).disabled).toBe(false);
  });
  it('Preview is a plain button, so it never submits (saves) the form', () => {
    render(<FairSettingsForm initial={{ enabled: true, source: 'sample', mela: null }} />);
    expect((screen.getByRole('button', { name: 'Preview' }) as HTMLButtonElement).type).toBe('button');
  });
});
