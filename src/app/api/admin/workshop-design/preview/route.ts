import { auth } from '@/auth';
import { handle, json } from '@/lib/api';
import { requireAdmin } from '@/lib/authz';
import { DESIGN_PREVIEW_COOKIE } from '@/lib/workshop-design';
export const dynamic = 'force-dynamic';
const secure = (req: Request) => new URL(req.url).protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https';
const cookie = (req: Request, value: string, extra = '') =>
  `${DESIGN_PREVIEW_COOKIE}=${value}; Path=/; HttpOnly; SameSite=lax${secure(req) ? '; Secure' : ''}${extra}`;
export const POST = (req: Request) => handle(async () => {
  requireAdmin(await auth());
  return json({ ok: true }, 200, { 'cache-control': 'no-store', 'set-cookie': cookie(req, 'taped') });
});
export const DELETE = (req: Request) => handle(async () => {
  requireAdmin(await auth());
  return json({ ok: true }, 200, { 'cache-control': 'no-store', 'set-cookie': cookie(req, '', '; Max-Age=0') });
});
