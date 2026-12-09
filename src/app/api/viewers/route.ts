import { handle, json } from '@/lib/api';
import { proxyAddress } from '@/lib/actors';
import { ApiError } from '@/lib/errors';
import * as limits from '@/lib/engagement-limits';
import { viewersNow } from '@/lib/viewers';
import { VIEWERS_MAX_IDS } from '@/lib/viewers-shared';
export const dynamic = 'force-dynamic';

/** Public: GET /api/viewers?ids=p1,p2 -> { counts: { p1: 8 } }. Only products with more than five visitors appear. */
export const GET = (req: Request) => handle(async () => {
  if (!limits.viewersReadLimiter.hit(proxyAddress(req.headers))) throw new ApiError(429, 'Too many requests.');
  const raw = new URL(req.url).searchParams.get('ids') ?? '';
  const ids = [...new Set(raw.split(',').filter(id => /^p\d+$/.test(id)))].slice(0, VIEWERS_MAX_IDS);
  return json({ counts: await viewersNow(ids) }, 200, { 'cache-control': 'no-store' });
});
