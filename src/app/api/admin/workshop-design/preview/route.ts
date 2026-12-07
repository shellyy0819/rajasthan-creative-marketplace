import { auth } from '@/auth';
import { handle, json } from '@/lib/api';
import { requireAdmin } from '@/lib/authz';
import { sharedCookieDomain } from '@/lib/hosts';
import { DESIGN_PREVIEW_COOKIE } from '@/lib/workshop-design';
export const dynamic = 'force-dynamic';
const secure = (req: Request) => new URL(req.url).protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https';
// With the dashboard on its own host the cookie must reach the public host too, so it carries the shared COOKIE_DOMAIN (same rule as the session cookie).
const cookie = (req: Request, value: string, extra = '') => {
  const domain = sharedCookieDomain();
  return `${DESIGN_PREVIEW_COOKIE}=${value}; Path=/; HttpOnly; SameSite=lax${secure(req) ? '; Secure' : ''}${domain ? `; Domain=${domain}` : ''}${extra}`;
};
export const POST = (req: Request) => handle(async () => {
  requireAdmin(await auth());
  return json({ ok: true }, 200, { 'cache-control': 'no-store', 'set-cookie': cookie(req, 'taped') });
});
export const DELETE = (req: Request) => handle(async () => {
  requireAdmin(await auth());
  return json({ ok: true }, 200, { 'cache-control': 'no-store', 'set-cookie': cookie(req, '', '; Max-Age=0') });
});
