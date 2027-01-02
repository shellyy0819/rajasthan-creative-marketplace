import { revalidatePath, revalidateTag } from 'next/cache';
import { auth } from '@/auth';
import { handle, json, readJson } from '@/lib/api';
import { requireAdmin } from '@/lib/authz';
import { CHRISTMAS_FINDS_TAG, listChristmasFinds, MAX_CHRISTMAS_FINDS, saveChristmasFindIds } from '@/lib/christmas-finds';
export const dynamic = 'force-dynamic';
const NO_STORE = { 'cache-control': 'no-store' };

/** The picked products that are still published, in order, with just what the Settings card shows. */
async function picked() {
  const products = (await listChristmasFinds()).map(p => ({ id: p.id, name: p.name, category: p.category, pricePaise: p.pricePaise }));
  return { products, max: MAX_CHRISTMAS_FINDS };
}

export const GET = () => handle(async () => {
  requireAdmin(await auth());
  return json(await picked(), 200, NO_STORE);
});

/** Saves the picks (`{ ids: string[] }`, in the order to show them) and clears the cached home block so the change shows at once. */
export const PUT = (req: Request) => handle(async () => {
  const admin = requireAdmin(await auth());
  const body = await readJson(req) as { ids?: unknown } | null;
  await saveChristmasFindIds(body?.ids, admin.email);
  try { revalidateTag(CHRISTMAS_FINDS_TAG, { expire: 0 }); } catch { /* not inside a request (tests): nothing is cached */ }
  revalidatePath('/', 'layout');
  return json(await picked(), 200, NO_STORE);
});
