import { isBot, proxyAddress, viewerActor } from '@/lib/actors';
import { handle, readJson } from '@/lib/api';
import { ApiError } from '@/lib/errors';
import * as limits from '@/lib/engagement-limits';
import { cleanLeadParams, isLead, isLeadPath, recordLead } from '@/lib/leads';
export const dynamic = 'force-dynamic';

/** Public beacon: the page sends the query params of a marketing link ({ path, params }). Nothing is returned; bots and non-marketing visits are dropped quietly. */
export const POST = (req: Request) => handle(async () => {
  if (!/^application\/json\b/i.test(req.headers.get('content-type') ?? '')) throw new ApiError(415, 'Content-Type must be application/json');
  // The address our own proxy saw (last X-Forwarded-For entry): the first entries are client-supplied, so they must not pick the limit or the visitor hash.
  const ip = proxyAddress(req.headers);
  if (!limits.leadLimiter.hit(ip)) throw new ApiError(429, 'Too many requests.');
  const body = await readJson(req);
  const b = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  if (!isLeadPath(b.path)) throw new ApiError(400, 'path must be / or /workshops.');
  const params = cleanLeadParams(b.params);
  const ua = req.headers.get('user-agent');
  if (isLead(params) && !isBot(ua)) {
    // Backstop: however many addresses a client invents, the table grows by at most this many rows an hour.
    if (!limits.leadSiteLimiter.hit('site')) throw new ApiError(429, 'Too many requests.');
    await recordLead({ path: b.path, params, actor: viewerActor({ ip, userAgent: ua! }) });
  }
  return new Response(null, { status: 204 });
});
