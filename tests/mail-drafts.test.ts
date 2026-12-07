import { describe, expect, it } from 'vitest';
import { MAILTO_BODY_MAX, buildMailto, passOnDraft, replyTemplates } from '@/lib/mail-drafts';

describe('buildMailto', () => {
  it('encodes spaces, ampersands and quotes, and uses CRLF line breaks', () => {
    const href = buildMailto({ to: 'maya@example.com', subject: 'Re: Lac & “Craft”', body: 'Hi Maya,\nSee you.' });
    expect(href.startsWith('mailto:maya@example.com?subject=')).toBe(true);
    expect(href).toContain('Re%3A%20Lac%20%26%20');
    expect(href).toContain('&body=Hi%20Maya%2C%0D%0ASee%20you.');
    expect(href).not.toContain(' ');
  });
  it('keeps a line break typed in the subject out of the link', () => {
    const href = buildMailto({ to: 'a@b.co', subject: 'one\r\ntwo', body: 'x' });
    expect(decodeURIComponent(href.split('subject=')[1].split('&body=')[0])).toBe('one two');
  });
  it('cuts a long body at MAILTO_BODY_MAX characters', () => {
    const href = buildMailto({ to: 'a@b.co', subject: 's', body: 'x'.repeat(5000) });
    expect(decodeURIComponent(href.split('&body=')[1])).toHaveLength(MAILTO_BODY_MAX);
  });
  it('does not let the address carry extra headers', () => {
    expect(buildMailto({ to: 'a@b.co?bcc=boss@b.co', subject: 's', body: 'b' }).split('?')).toHaveLength(2);
  });
  it('works with no address yet', () => {
    expect(buildMailto({ to: '', subject: 's', body: 'b' }).startsWith('mailto:?subject=')).toBe(true);
  });
});

describe('replyTemplates', () => {
  const p = { firstName: 'Maya', title: 'Lac Craft' };
  it('has a with-date and a without-date text that greet by first name and quote the workshop', () => {
    const { templates } = replyTemplates({ ...p, kind: 'again' });
    expect(templates.map(t => t.id)).toEqual(['date', 'nodate']);
    for (const t of templates) { expect(t.body).toContain('Hi Maya,'); expect(t.body).toContain('“Lac Craft”'); expect(t.body).toContain('[Your name]'); }
    expect(templates[0].body).toContain('[date] at [place]');
    expect(templates[1].body).toContain("I don't have a new date yet");
  });
  it('starts on the text that fits what was asked', () => {
    expect(replyTemplates({ ...p, kind: 'again' }).initial).toBe('date');
    expect(replyTemplates({ ...p, kind: 'next' }).initial).toBe('nodate');
  });
});

describe('passOnDraft', () => {
  it('carries the visitor, the choice and the message, and asks the host to reply directly', () => {
    const d = passOnDraft({ hostName: 'Marwar Lac', title: 'Lac Craft', name: 'Maya Sharma', email: 'maya@example.com', kind: 'again', message: 'Weekends work best.' });
    expect(d.subject).toBe('Someone asked you to run “Lac Craft” again');
    for (const part of ['Hi Marwar Lac,', 'Maya Sharma', 'maya@example.com', 'Run it again', 'Weekends work best.', 'Please reply to Maya directly. Craftofy takes no payment and stays out of the conversation.', '[Your name]']) expect(d.body).toContain(part);
  });
  it('has no phone in it and takes none', () => {
    const d = passOnDraft({ hostName: 'H', title: 'T', name: 'Maya', email: 'maya@example.com', kind: 'next', message: null });
    expect(d.body).not.toMatch(/\d{6,}/);
    expect(d.subject).toBe('Someone asked you when the next “T” is');
    // @ts-expect-error the draft takes no phone number
    passOnDraft({ hostName: 'H', title: 'T', name: 'M', email: 'm@e.co', kind: 'next', message: null, phone: '9876543210' });
  });
  it('keeps line breaks in the visitor’s name out of the subject and the first lines', () => {
    const d = passOnDraft({ hostName: 'H', title: 'T\r\nBcc: x', name: 'Maya\nBcc: y', email: 'm@e.co', kind: 'again', message: null });
    expect(d.subject).not.toMatch(/[\r\n]/);
  });
  it('indents a visitor message so its lines cannot pass for the real Name and Email lines', () => {
    const d = passOnDraft({ hostName: 'H', title: 'T', name: 'Maya', email: 'maya@example.com', kind: 'again', message: 'hi\nName: Someone Else' });
    expect(d.body).not.toMatch(/^Name: Someone Else/m);
    expect(d.body).toContain('  Name: Someone Else');
  });
});
