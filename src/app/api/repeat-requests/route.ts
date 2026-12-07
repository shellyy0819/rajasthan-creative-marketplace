import { proxyAddress } from '@/lib/actors';
import { handle, json, readJson } from '@/lib/api';
import { ApiError } from '@/lib/errors';
import * as limits from '@/lib/engagement-limits';
import { createRepeatRequest } from '@/lib/repeat-requests';
export const dynamic = 'force-dynamic';

/** "Pre-book the next one" on an ended workshop. Public: no sign-in. The request only reaches the host once the emailed code is confirmed. */
export const POST = (req: Request) => handle(async () => {
  if (!limits.repeatRequestLimiter.hit(proxyAddress(req.headers))) throw new ApiError(429, 'Too many requests.');
  const body = await readJson(req);
  // hidden "company website" field: people never fill it, form-spamming bots do. Pretend success, store nothing.
  if (body && typeof body === 'object' && !Array.isArray(body) && (body as Record<string, unknown>).companyWebsite) return json({ ok: true }, 201);
  if (!limits.repeatAnonLimiter.hit('all')) throw new ApiError(429, 'Too many requests.');
  const created = await createRepeatRequest(body);
  return json({ ok: true, id: created.id, needsCode: created.needsCode }, 201);
});
