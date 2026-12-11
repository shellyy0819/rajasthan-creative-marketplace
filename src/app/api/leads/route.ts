import { isBot, proxyAddress, viewerActor } from '@/lib/actors';
import { handle, readJson } from '@/lib/api';
import { ApiError } from '@/lib/errors';
import * as limits from '@/lib/engagement-limits';
import { isLeadPath } from '@/lib/lead-config';
import { getLeadKeys } from '@/lib/lead-settings';
import { pickLeadParams, recordLead } from '@/lib/leads';
export const dynamic = 'force-dynamic';

/** Public beacon: the page sends the query params of a marketing link ({ path, params }). Nothing is returned; bots and visits with none of the tracked keys are dropped quietly. */
export const POST = (req: Request) => handle(async () => {
  if (!/^application\/json\b/i.test(req.headers.get('content-type') ?? '')) throw new ApiError(415, 'Content-Type must be application/json');
  // The address our own proxy saw (last X-Forwarded-For entry): the first entries are client-supplied, so they must not pick the limit or the visitor hash.
  const ip = proxyAddress(req.headers);
  if (!limits.leadLimiter.hit(ip)) throw new ApiError(429, 'Too many requests.');
  const body = await readJson(req);
  const b = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  if (!isLeadPath(b.path)) throw new ApiError(400, 'path is not a page that tracks marketing links.');
  const params = pickLeadParams(b.params, await getLeadKeys()); // only the keys an admin tracks (Dashboard > Leads)
  const ua = req.headers.get('user-agent');
  if (Object.keys(params).length > 0 && !isBot(ua)) {
    // A new lead spends one slot of the address's share and of the site's. Both are reserved before the insert (so concurrent requests cannot all pass the check) and given back when nothing new was stored (a repeat visit costs nothing).
    if (!limits.leadIpStoredLimiter.check(ip) || !limits.leadSiteLimiter.check('site')) throw new ApiError(429, 'Too many requests.');
    limits.leadIpStoredLimiter.hit(ip); limits.leadSiteLimiter.hit('site');
    let stored = false;
    try { stored = await recordLead({ path: b.path, params, actor: viewerActor({ ip, userAgent: ua! }) }); }
    finally { if (!stored) { limits.leadIpStoredLimiter.release(ip); limits.leadSiteLimiter.release('site'); } }
  }
  return new Response(null, { status: 204 });
});
