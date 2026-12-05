import { cache } from 'react';
import { cookies } from 'next/headers';
import { auth } from '@/auth';
import { DESIGN_PREVIEW_COOKIE, chooseDesign, liveWorkshopDesign, type WorkshopDesign } from './workshop-design';

/** The workshop page design for this request; never throws. Any failure reading the setting, the cookie or the session means `current`. */
export const designForRequest = cache(async (): Promise<{ design: WorkshopDesign; previewing: boolean }> => {
  try {
    const live = await liveWorkshopDesign();
    if (live === 'taped') return { design: 'taped', previewing: false };
    const raw = (await cookies()).get(DESIGN_PREVIEW_COOKIE)?.value;
    if (raw !== 'taped') return { design: 'current', previewing: false };
    return chooseDesign(live, raw, await auth());
  } catch (e) {
    console.error('Could not choose the workshop page design; using the current one.', e instanceof Error ? e.message : e);
    return { design: 'current', previewing: false };
  }
});
