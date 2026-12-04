import { revalidatePath } from 'next/cache';
import { auth } from '@/auth';
import { handle, json, readJson } from '@/lib/api';
import { requireStaff } from '@/lib/authz';
import { ApiError } from '@/lib/errors';
import * as limits from '@/lib/engagement-limits';
import { confirmEmailChange } from '@/lib/profile-emails';
import { getProfileByEmail } from '@/lib/users';
export const dynamic = 'force-dynamic';
// The seller types the code from the email; if it is right the new address is saved. Returns the updated profile.
export const POST = (req: Request) => handle(async () => {
  const user = requireStaff(await auth());
  const mine = await getProfileByEmail(user.email);
  if (!limits.emailChangeLimiter.hit(mine.userId)) throw new ApiError(429, 'Too many requests. Please try again later.');
  const b = await readJson(req);
  const kind = b && typeof b === 'object' ? (b as Record<string, unknown>).kind : undefined;
  const saved = await confirmEmailChange(mine.userId, kind, b);
  revalidatePath('/', 'layout'); // the public email shows on product and maker pages
  return json(saved, 200, { 'cache-control': 'no-store' });
});
