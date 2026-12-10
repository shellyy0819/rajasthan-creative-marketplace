import crypto from 'node:crypto';
import { getDb } from '../db/client';
import { leads } from '../db/schema';

import { LEAD_PATHS, LEAD_TRIGGER_KEY, type LeadPath } from './lead-config';

export { LEAD_PATHS, LEAD_TRIGGER_KEY, type LeadPath };

export const MAX_KEYS = 30;
const MAX_KEY_LEN = 60;
const MAX_VALUE_LEN = 500;
const MAX_VALUES_PER_KEY = 5;
const KEY_OK = /^[A-Za-z0-9_.\-\[\]]+$/;

export type LeadParams = Record<string, string | string[]>;

/** Keeps the keys and values a visitor's URL may carry into the database: any key name, any text value, bounded in count and size. Repeated keys become a list. */
export function cleanLeadParams(input: unknown): LeadParams {
  const out: LeadParams = Object.create(null);
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ...out };
  let n = 0;
  for (const [rawKey, raw] of Object.entries(input as Record<string, unknown>)) {
    const key = rawKey.trim();
    if (!key || key.length > MAX_KEY_LEN || !KEY_OK.test(key) || key === '__proto__') continue;
    const vals = (Array.isArray(raw) ? raw : [raw])
      .filter((v): v is string | number | boolean => ['string', 'number', 'boolean'].includes(typeof v))
      .map(v => String(v).trim().slice(0, MAX_VALUE_LEN))
      .slice(0, MAX_VALUES_PER_KEY);
    if (!vals.length) continue;
    if (++n > MAX_KEYS) break;
    out[key] = vals.length === 1 ? vals[0] : vals;
  }
  return { ...out };
}

export const isLeadPath = (v: unknown): v is LeadPath => typeof v === 'string' && (LEAD_PATHS as readonly string[]).includes(v);
export const isLead = (params: LeadParams) => Object.prototype.hasOwnProperty.call(params, LEAD_TRIGGER_KEY);

/** Same keys and values in any order give the same text, so ?a=1&b=2 and ?b=2&a=1 count once. */
const canonical = (params: LeadParams) =>
  JSON.stringify(Object.keys(params).sort().map(k => [k, params[k]]));

/** True when a new row was stored, false when the same visitor already sent the same links today. */
export async function recordLead({ path, params, actor }: { path: LeadPath; params: LeadParams; actor: string }): Promise<boolean> {
  const dedupeKey = crypto.createHash('sha256').update(`${actor}|${path}|${canonical(params)}`).digest('hex');
  const rows = await getDb().insert(leads).values({ path, params, actor, dedupeKey }).onConflictDoNothing().returning({ id: leads.id });
  return rows.length > 0;
}
