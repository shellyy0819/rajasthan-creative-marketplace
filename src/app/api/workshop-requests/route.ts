import { auth } from '@/auth';
import { clientIp } from '@/lib/actors';
import { handle, json, readJson } from '@/lib/api';
import { requireAdmin } from '@/lib/authz';
import { ApiError } from '@/lib/errors';
import * as limits from '@/lib/engagement-limits';
import { draftForSeller } from '@/lib/seller-draft';
import { createWorkshopRequest, listWorkshopRequests } from '@/lib/workshop-requests';
export const dynamic = 'force-dynamic';

export const POST = (req: Request) => handle(async () => {
  if (!limits.workshopRequestLimiter.hit(clientIp(req.headers))) throw new ApiError(429, 'Too many requests.');
  const body = await readJson(req);
  // hidden "company website" field: people never fill it, form-spamming bots do. Pretend success, store nothing.
  if (body && typeof body === 'object' && !Array.isArray(body) && (body as Record<string, unknown>).companyWebsite) return json({ ok: true }, 201);
  // A signed-in account's own address is already verified (Google checked it), so the code is skipped for that address only. A deactivated account counts as signed out.
  const user = (await auth())?.user;
  const { alreadyVerified, notified, ...created } = await createWorkshopRequest(body, { verifiedEmail: user && user.active !== false ? user.email ?? undefined : undefined });
  // A seller's own request also becomes a Draft listing of theirs; it never makes the submit fail.
  if (alreadyVerified) { try { await draftForSeller(created); } catch { /* the team can still list it from the request */ } }
  // 'unverified': the form asks for the emailed code; 'received': nothing more to do; verified: true says the code was not needed (notified: the team was emailed)
  return json({ ok: true, id: created.id, email: created.email, status: created.status, ...(alreadyVerified ? { verified: true, notified: notified === true } : {}) }, 201);
});

export const GET = () => handle(async () => {
  requireAdmin(await auth());
  return json(await listWorkshopRequests(), 200, { 'cache-control': 'no-store' });
});
