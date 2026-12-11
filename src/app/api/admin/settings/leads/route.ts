import { revalidatePath } from 'next/cache';
import { auth } from '@/auth';
import { handle, json, readJson } from '@/lib/api';
import { requireAdmin } from '@/lib/authz';
import { getLeadSettings, saveLeadSettings } from '@/lib/lead-settings';
export const dynamic = 'force-dynamic';
const NO_STORE = { 'cache-control': 'no-store' };

export const GET = () => handle(async () => {
  requireAdmin(await auth());
  return json(await getLeadSettings(), 200, NO_STORE);
});
export const PUT = (req: Request) => handle(async () => {
  const admin = requireAdmin(await auth());
  const saved = await saveLeadSettings(await readJson(req), admin.email);
  revalidatePath('/', 'layout');   // the page's tracker follows the new list on the next visit
  return json(saved, 200, NO_STORE);
});
