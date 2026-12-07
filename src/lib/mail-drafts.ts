import { KIND_ASKED, type RepeatKind } from './repeat-requests-shared';

/** Client-safe. Mail apps refuse very long mailto links, so a body is cut here (about a page of text). */
export const MAILTO_BODY_MAX = 1500;

const oneLine = (v: string) => v.replace(/[\r\n\u2028\u2029\u0085]+/g, ' ').trim();
/** A visitor's message goes in indented, so none of its lines can pass for the Name or Email line of the draft. */
const indented = (v: string) => v.replace(/\r\n?|[\u2028\u2029\u0085]/g, '\n').replace(/\n/g, '\n  ');
const crlf = (v: string) => v.replace(/\r\n|\r|\n/g, '\r\n');

/** `mailto:` link for a hand-written email. Craftofy sends nothing: the person's own mail app does. */
export function buildMailto(d: { to: string; subject: string; body: string }): string {
  const to = encodeURI(d.to.trim()).replace(/[?#&]/g, encodeURIComponent); // an address cannot add headers of its own
  return `mailto:${to}?subject=${encodeURIComponent(oneLine(d.subject))}&body=${encodeURIComponent(crlf(d.body.slice(0, MAILTO_BODY_MAX)))}`;
}

export type DraftTemplate = { id: string; label: string; body: string };

/** The two texts a host can start from when answering a visitor. Text in [brackets] is for the host to fill in. */
export function replyTemplates(p: { firstName: string; title: string; kind: RepeatKind }): { templates: DraftTemplate[]; initial: string } {
  const hi = `Hi ${oneLine(p.firstName)}, thanks for asking about “${oneLine(p.title)}”.`;
  const sign = '\n\nWarm regards,\n[Your name]';
  return {
    templates: [
      { id: 'date', label: 'I have a new date', body: `${hi} I'm planning another one on [date] at [place]. Would you like me to keep a place for you?${sign}` },
      { id: 'nodate', label: 'No date yet', body: `${hi} I don't have a new date yet. I'll write to you as soon as I do.${sign}` },
    ],
    initial: p.kind === 'again' ? 'date' : 'nodate',
  };
}

/** What an admin sends a host when the automatic email did not reach them. Takes no phone number: it cannot carry one. */
export function passOnDraft(p: { hostName: string; title: string; name: string; email: string; kind: RepeatKind; message: string | null }): { subject: string; body: string } {
  const title = oneLine(p.title), name = oneLine(p.name);
  return {
    subject: p.kind === 'again' ? `Someone asked you to run “${title}” again` : `Someone asked you when the next “${title}” is`,
    body: [
      `Hi ${oneLine(p.hostName)},\n\n`,
      `${name} asked about “${title}”, which has ended.\n\n`,
      `Asked: ${KIND_ASKED[p.kind]}\n`,
      p.message ? `Message: ${indented(p.message)}\n` : '',
      `Name: ${name}\nEmail: ${oneLine(p.email)}\n\n`,
      `Please reply to ${name.split(' ')[0]} directly. Craftofy takes no payment and stays out of the conversation.\n\n`,
      'Thanks,\n[Your name]',
    ].join(''),
  };
}
