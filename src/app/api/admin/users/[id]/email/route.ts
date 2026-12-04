import { auth } from '@/auth';
import { handle, json, readJson } from '@/lib/api';
import { requireAdmin } from '@/lib/authz';
import { changeUserEmail } from '@/lib/users';
export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const POST = (req: Request, { params }: Ctx) => handle(async () => {
  const admin = requireAdmin(await auth());
  const { id } = await params;
  if (!UUID.test(id)) return json({ error: 'User not found.' }, 404);
  return json(await changeUserEmail(id, await readJson(req), admin.email));
});
