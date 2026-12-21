import { revalidatePath, revalidateTag } from 'next/cache';
import { auth } from '@/auth';
import { handle, json } from '@/lib/api';
import { requireAdmin } from '@/lib/authz';
import { bumpPaintingsVersion, getPaintingsVersion, PAINTINGS_TAG } from '@/lib/christmas-cache';
export const dynamic = 'force-dynamic';
const NO_STORE = { 'cache-control': 'no-store' };

export const GET = () => handle(async () => {
  requireAdmin(await auth());
  return json({ version: await getPaintingsVersion() }, 200, NO_STORE);
});

/** "Refresh paintings": the server's saved list is dropped and the version goes up, so every visitor's saved photos are dropped on their next visit. */
export const POST = () => handle(async () => {
  const admin = requireAdmin(await auth());
  const version = await bumpPaintingsVersion(admin.email);
  try { revalidateTag(PAINTINGS_TAG, { expire: 0 }); } catch { /* not inside a request (tests): nothing is cached */ }
  revalidatePath('/', 'layout');
  return json({ version }, 200, NO_STORE);
});
