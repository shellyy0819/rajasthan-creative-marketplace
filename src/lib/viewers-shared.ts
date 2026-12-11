/** A product card shows "N viewing now" only when MORE than this many visitors have the page open. Fewer is never shown, so a quiet product never reveals who is looking. */
export const VIEWERS_HOT_AFTER = 5;
/** A product page open and visible tells the server every this many milliseconds. */
export const HEARTBEAT_MS = 15_000;
/** A visitor counts as viewing until this long after their last heartbeat (two missed beats and a little slack). */
export const VIEWING_WINDOW_MS = 40_000;
/** Cards on screen ask for their counts this often. */
export const VIEWERS_POLL_MS = 20_000;
/** The most products one request may ask about. */
export const VIEWERS_MAX_IDS = 60;
