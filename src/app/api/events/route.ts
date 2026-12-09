import { auth } from '@/auth';
import { clientIp, isBot, proxyAddress, viewerActor } from '@/lib/actors';
import { handle, readJson } from '@/lib/api';
import { ApiError } from '@/lib/errors';
import { recordEvent, recordWorkshopEvent, type EventType } from '@/lib/engagement';
import { DWELL_PAGES, recordDwell, type DwellPage } from '@/lib/dwell';
import { recordViewing } from '@/lib/viewers';
import * as limits from '@/lib/engagement-limits';
import { METHOD_EVENTS, WORKSHOP_EVENTS, type WorkshopTrackType } from '@/lib/track';
export const dynamic = 'force-dynamic';
const TYPES: readonly string[] = ['view', 'contact', 'artist', ...METHOD_EVENTS];
const WORKSHOP_TYPES: readonly string[] = WORKSHOP_EVENTS;

export const POST = (req: Request) => handle(async () => {
  if (!/^application\/json\b/i.test(req.headers.get('content-type') ?? '')) throw new ApiError(415, 'Content-Type must be application/json');
  const ip = clientIp(req.headers);
  if (!limits.eventLimiter.hit(ip)) throw new ApiError(429, 'Too many requests.');
  const body = await readJson(req);
  const b = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const ua = req.headers.get('user-agent');
  // A workshop event names a workshop; a product event names a product (never both).
  if (b.workshopId !== undefined) {
    if (b.productId !== undefined) throw new ApiError(400, 'Send either productId or workshopId.');
    if (typeof b.type !== 'string' || !WORKSHOP_TYPES.includes(b.type)) throw new ApiError(400, `type must be one of: ${WORKSHOP_TYPES.join(', ')}.`);
    if (typeof b.workshopId !== 'string' || !/^w\d+$/.test(b.workshopId)) throw new ApiError(400, 'workshopId must look like w1.');
    if (!isBot(ua)) await recordWorkshopEvent({ workshopId: b.workshopId, type: b.type as WorkshopTrackType, actor: viewerActor({ ip, userAgent: ua! }) });
    return new Response(null, { status: 204 });
  }
  if (b.type === 'dwell') {
    if (typeof b.productId !== 'string' || !/^p\d+$/.test(b.productId)) throw new ApiError(400, 'productId must look like p1.');
    if (typeof b.page !== 'string' || !(DWELL_PAGES as readonly string[]).includes(b.page)) throw new ApiError(400, `page must be one of: ${DWELL_PAGES.join(', ')}.`);
    if (typeof b.seconds !== 'number' || !Number.isFinite(b.seconds) || b.seconds < 1) throw new ApiError(400, 'seconds must be a number of 1 or more.');
    // Time on a product is for the admin to judge real interest, so the admin's own browsing (and bots) must not count. A deactivated account is ignored too.
    const user = isBot(ua) ? undefined : (await auth())?.user;
    if (isBot(ua) || user?.role === 'admin' || user?.active === false) return new Response(null, { status: 204 });
    // Time is a number a visitor could pad, so the visitor and the limit come from the address our proxy saw and nothing the caller writes:
    // not X-Forwarded-For entries, and not the User-Agent, which a client picks freely and could vary to look like many visitors.
    const address = proxyAddress(req.headers);
    if (!limits.dwellLimiter.hit(address)) throw new ApiError(429, 'Too many requests.');
    await recordDwell({ productId: b.productId, page: b.page as DwellPage, actor: viewerActor({ ip: address, userAgent: '' }), seconds: b.seconds });
    return new Response(null, { status: 204 });
  }
  if (b.type === 'viewing') {
    if (typeof b.productId !== 'string' || !/^p\d+$/.test(b.productId)) throw new ApiError(400, 'productId must look like p1.');
    // "N viewing now" is a public number, so the admin's own browsing, bots and deactivated accounts must not move it.
    const user = isBot(ua) ? undefined : (await auth())?.user;
    if (isBot(ua) || user?.role === 'admin' || user?.active === false) return new Response(null, { status: 204 });
    // The viewer and the limit come from the address our proxy saw and nothing the caller writes: not X-Forwarded-For entries, and not the User-Agent either,
    // which a client picks freely and could vary to look like a crowd. So one address is at most one viewer (people sharing an office address count once).
    const address = proxyAddress(req.headers);
    if (!limits.viewingLimiter.hit(address)) throw new ApiError(429, 'Too many requests.');
    await recordViewing({ productId: b.productId, actor: viewerActor({ ip: address, userAgent: '' }) });
    return new Response(null, { status: 204 });
  }
  if (typeof b.type !== 'string' || !TYPES.includes(b.type)) throw new ApiError(400, `type must be one of: ${TYPES.join(', ')}.`);
  if (typeof b.productId !== 'string' || !/^p\d+$/.test(b.productId)) throw new ApiError(400, 'productId must look like p1.');
  if (b.source !== undefined && b.source !== 'artist') throw new ApiError(400, 'source must be artist.');
  if (b.source !== 'artist' && !isBot(ua)) await recordEvent({ productId: b.productId, type: b.type as EventType, actor: viewerActor({ ip, userAgent: ua! }) });
  return new Response(null, { status: 204 });
});
