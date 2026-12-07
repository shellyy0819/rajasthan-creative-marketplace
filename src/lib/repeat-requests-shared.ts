/** Client-safe pieces of "Pre-book the next one": the choices, the limits, the row shapes and the small rules the dashboards share. */
export const REPEAT_KINDS = ['again', 'next'] as const;
export type RepeatKind = (typeof REPEAT_KINDS)[number];
/** `sent` reached the host; `sent_to_team` reached only Craftofy (the host has no address); `not_sent` reached nobody. */
export type MailState = 'sent' | 'sent_to_team' | 'not_sent';

export const MAX_NAME = 80;
export const MAX_EMAIL = 254;
export const MAX_MESSAGE = 500;

/** What the visitor chose, in the words the dialog and the dashboards use. */
export const KIND_ASKED: Record<RepeatKind, string> = { again: 'Run it again', next: 'When is the next one?' };

/** A confirmed request as a host may see it: never the phone number. */
export type RepeatRequest = {
  id: string; createdAt: string; workshopId: string; workshopTitle: string; kind: RepeatKind;
  name: string; email: string; message: string | null; mailState: MailState; closedAt: string | null;
};
/** The same request as an admin sees it: the phone number is for staff only. */
export type AdminRepeatRequest = RepeatRequest & { phone: string | null };

/** The host did not get the mail (or only the team did) and nobody has closed the request yet: an admin should pass it on by hand. */
export const needsPassOn = (r: Pick<RepeatRequest, 'mailState' | 'closedAt'>): boolean => r.mailState !== 'sent' && !r.closedAt;

/** One row per workshop with open requests: how many of each choice and the newest one, most-asked first. */
export function summarizeByWorkshop(rows: RepeatRequest[]): { workshopId: string; workshopTitle: string; again: number; next: number; latest: string }[] {
  const by = new Map<string, { workshopId: string; workshopTitle: string; again: number; next: number; latest: string }>();
  for (const r of rows) {
    if (r.closedAt) continue;
    const s = by.get(r.workshopId) ?? { workshopId: r.workshopId, workshopTitle: r.workshopTitle, again: 0, next: 0, latest: r.createdAt };
    s[r.kind] += 1;
    if (r.createdAt > s.latest) s.latest = r.createdAt;
    by.set(r.workshopId, s);
  }
  return [...by.values()].sort((a, b) => (b.again + b.next) - (a.again + a.next) || (a.latest < b.latest ? 1 : -1));
}
