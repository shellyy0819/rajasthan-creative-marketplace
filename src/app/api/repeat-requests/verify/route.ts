import { proxyAddress } from '@/lib/actors';
import { handle, json, readJson } from '@/lib/api';
import { ApiError } from '@/lib/errors';
import * as limits from '@/lib/engagement-limits';
import { verifyRepeatRequestCode } from '@/lib/repeat-requests';
export const dynamic = 'force-dynamic';

export const POST = (req: Request) => handle(async () => {
  if (!limits.repeatVerifyLimiter.hit(proxyAddress(req.headers))) throw new ApiError(429, 'Too many requests.');
  const body = await readJson(req);
  const b = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  await verifyRepeatRequestCode(b.id, b.code);
  return json({ ok: true });
});
