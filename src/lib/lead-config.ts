/** Safe for browser code: no database imports. */

/** Pages whose marketing links are tracked. */
export const LEAD_PATHS = ['/', '/workshops'] as const;
export type LeadPath = (typeof LEAD_PATHS)[number];

/** A visit becomes a lead when its URL carries this key. Every other key on the same URL is stored with it. */
export const LEAD_TRIGGER_KEY = 'marketing_source';
