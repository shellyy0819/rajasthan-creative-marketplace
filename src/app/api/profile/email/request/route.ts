import { auth } from '@/auth';
import { handle, json, readJson } from '@/lib/api';
import { requireStaff } from '@/lib/authz';
import { ApiError } from '@/lib/errors';
import * as limits from '@/lib/engagement-limits';
import { requestEmailChange } from '@/lib/profile-emails';
import { getProfileByEmail } from '@/lib/users';
export const dynamic = 'force-dynamic';
// A signed-in seller (or admin) asks to change their public or private email: a code is mailed to the NEW address and nothing changes yet.
export const POST = (req: Request) => handle(async () => {
  const user = requireStaff(await auth());
  const mine = await getProfileByEmail(user.email);
  if (!limits.emailChangeLimiter.hit(mine.userId)) throw new ApiError(429, 'Too many requests. Please try again later.');
  const b = await readJson(req);
  const kind = b && typeof b === 'object' ? (b as Record<string, unknown>).kind : undefined;
  return json(await requestEmailChange(mine.userId, kind, b, user.email), 200, { 'cache-control': 'no-store' });
});
