import { beforeEach, describe, expect, it, vi } from 'vitest';

const ga = vi.hoisted(() => ({ gaEvent: vi.fn() }));
vi.mock('@/lib/analytics', () => ga);

import { gaPopupCta, gaPopupDismiss, gaPopupView } from '@/lib/ga-events';

beforeEach(() => ga.gaEvent.mockClear());

describe('GA4 popup events', () => {
  it('popup_view says which popup, for whom, and what brought it up', () => {
    gaPopupView('workshops', 'timer');
    gaPopupView('customer_welcome', 'second_page');
    expect(ga.gaEvent.mock.calls).toEqual([
      ['popup_view', { popup_id: 'workshops', audience: 'visitor', trigger: 'timer' }],
      ['popup_view', { popup_id: 'customer_welcome', audience: 'customer', trigger: 'second_page' }],
    ]);
  });
  it('popup_cta_click names the popup and the button', () => {
    gaPopupCta('maker_invite', 'open_stall');
    expect(ga.gaEvent.mock.calls).toEqual([['popup_cta_click', { popup_id: 'maker_invite', cta: 'open_stall' }]]);
  });
  it('a click on a workshop tile also names the workshop, by its public id', () => {
    gaPopupCta('workshops', 'workshop_tile', 'w12');
    expect(ga.gaEvent.mock.calls).toEqual([['popup_cta_click', { popup_id: 'workshops', cta: 'workshop_tile', workshop_id: 'w12' }]]);
  });
  it('popup_dismiss names the popup and how it was closed', () => {
    gaPopupDismiss('workshops', 'backdrop');
    expect(ga.gaEvent.mock.calls).toEqual([['popup_dismiss', { popup_id: 'workshops', method: 'backdrop' }]]);
  });
});
