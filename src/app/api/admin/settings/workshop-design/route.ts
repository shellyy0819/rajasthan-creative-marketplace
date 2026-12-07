import { auth } from '@/auth';
import { handle, json, readJson } from '@/lib/api';
import { requireAdmin } from '@/lib/authz';
import { getWorkshopDesignSetting, saveWorkshopDesign } from '@/lib/workshop-design';
export const dynamic = 'force-dynamic';
const NO_STORE = { 'cache-control': 'no-store' };

export const GET = () => handle(async () => {
  requireAdmin(await auth());
  return json(await getWorkshopDesignSetting(), 200, NO_STORE);
});
// The workshop page is force-dynamic, so it follows the new setting on its next request: nothing to revalidate.
export const PUT = (req: Request) => handle(async () => {
  const admin = requireAdmin(await auth());
  return json(await saveWorkshopDesign(await readJson(req), admin.email), 200, NO_STORE);
});
