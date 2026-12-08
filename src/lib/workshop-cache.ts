import { revalidateTag, unstable_cache } from 'next/cache';

/** One tag for everything the public workshop list and workshop pages show: the listing itself, its prices, host, topic, city, seats left. */
export const WORKSHOPS_TAG = 'workshops';
/** The safety net for changes that do not clear the tag (a host renaming their profile, say): the data is re-read at least this often. */
const MAX_AGE_SECONDS = 120;
/** Entries survive a deploy, so the build is part of every key: a new build never reads the previous build's shape. */
const BUILD = process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.NEXT_BUILD_ID ?? 'dev';

/**
 * Reads workshop data through Next's data cache: the first visit asks the database, the following visits (any visitor) reuse the answer until a
 * workshop changes (`invalidateWorkshops`) or MAX_AGE_SECONDS pass. The loader must return JSON (no Dates). Outside a Next request (scripts,
 * tests) there is no cache and the loader simply runs.
 */
export async function cachedRead<T>(keyParts: string[], load: () => Promise<T>): Promise<T> {
  let ran = false;
  try {
    return await unstable_cache(async () => { ran = true; return load(); }, [BUILD, ...keyParts], { tags: [WORKSHOPS_TAG], revalidate: MAX_AGE_SECONDS })();
  } catch (e) {
    if (ran) throw e; // the loader itself failed: that is the real error
    return load(); // no cache to use here
  }
}

/** Call after anything that changes what the workshop list or a workshop page shows. The next visit re-reads the database. Does nothing outside a Next request. */
export function invalidateWorkshops(): void {
  try { revalidateTag(WORKSHOPS_TAG, { expire: 0 }); } catch { /* not inside a request (scripts, tests): nothing is cached */ }
}
