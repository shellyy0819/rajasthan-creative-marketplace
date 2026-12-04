import { auth } from '@/auth';
import { handle, json } from '@/lib/api';
import { requireAdmin } from '@/lib/authz';
import { runTrendFetch } from '@/lib/trend-fetch';
import { ApiError } from '@/lib/errors';
import { MAX_SEARCH } from '@/lib/trend-types';
import { listDigests, startManualDigest } from '@/lib/trend-store';
import { optionalText } from '@/lib/validate';
export const dynamic = 'force-dynamic';
const NO_STORE = { 'cache-control': 'no-store' };

export const GET = () => handle(async () => {
  requireAdmin(await auth());
  return json({ digests: await listDigests() }, 200, NO_STORE);
});
/** The body is optional: none (the Fetch trends button) is a normal fetch. `{ "manual": true }` starts an empty digest by hand instead, and `{ "search": "words" }` fetches for those words. */
async function readBody(req: Request | undefined): Promise<{ manual: boolean; search?: string }> {
  const body = await req?.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { manual: false };
  const { manual, search } = body as { manual?: unknown; search?: unknown };
  if ('manual' in body && typeof manual !== 'boolean') throw new ApiError(400, 'manual must be true or false.');
  return { manual: manual === true, search: manual === true ? undefined : optionalText(search, 'search', MAX_SEARCH) };
}

export const POST = (req?: Request) => handle(async () => {
  const admin = requireAdmin(await auth());
  const { manual, search } = await readBody(req);
  if (manual) return json(await startManualDigest(admin.email), 201, NO_STORE); // no key, no Gemini, no gap
  return json(search ? await runTrendFetch(admin.email, undefined, search) : await runTrendFetch(admin.email), 201, NO_STORE);
});
