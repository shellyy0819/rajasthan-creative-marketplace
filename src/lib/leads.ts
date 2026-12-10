import crypto from 'node:crypto';
import { getDb } from '../db/client';
import { leads } from '../db/schema';

import { KEY_OK, MAX_KEY_LEN } from './lead-config';


export const MAX_KEYS = 30;
const MAX_VALUE_LEN = 500;
const MAX_VALUES_PER_KEY = 5;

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


/** Only the keys the admin tracks, from what a visitor's link carried. Empty means the visit is not a lead. */
export function pickLeadParams(input: unknown, keys: readonly string[]): LeadParams {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const raw = input as Record<string, unknown>;
  const listed: Record<string, unknown> = {};
  // Pick first, then clean: a link stuffed with other keys cannot push a tracked one out of the key-count limit.
  for (const k of keys) if (Object.prototype.hasOwnProperty.call(raw, k)) listed[k] = raw[k];
  return cleanLeadParams(listed);
}

/** Same keys and values in any order give the same text, so ?a=1&b=2 and ?b=2&a=1 count once. */
const canonical = (params: LeadParams) =>
  JSON.stringify(Object.keys(params).sort().map(k => [k, params[k]]));

/** True when a new row was stored, false when the same visitor already sent the same links today. */
export async function recordLead({ path, params, actor }: { path: string; params: LeadParams; actor: string }): Promise<boolean> {
  const dedupeKey = crypto.createHash('sha256').update(`${actor}|${path}|${canonical(params)}`).digest('hex');
  const rows = await getDb().insert(leads).values({ path, params, actor, dedupeKey }).onConflictDoNothing().returning({ id: leads.id });
  return rows.length > 0;
}
