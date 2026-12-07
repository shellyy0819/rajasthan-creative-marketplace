import { revalidatePath } from 'next/cache';
import { auth } from '@/auth';
import { handle, json, readJson } from '@/lib/api';
import { requireAdmin } from '@/lib/authz';
import { ApiError } from '@/lib/errors';
import { setRepeatRequestClosed } from '@/lib/repeat-requests';
export const dynamic = 'force-dynamic';

/** An admin closes a request (handled) or opens it again. A closed request leaves the host's list. */
export const PATCH = (req: Request, { params }: { params: Promise<{ id: string }> }) => handle(async () => {
  requireAdmin(await auth());
  const body = await readJson(req);
  const closed = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).closed : undefined;
  if (typeof closed !== 'boolean') throw new ApiError(400, 'closed must be true or false.');
  const updated = await setRepeatRequestClosed((await params).id, closed);
  revalidatePath('/dashboard/repeat-requests');
  return json(updated);
});
