import { z } from 'zod';

export const gmailSendScope = 'https://www.googleapis.com/auth/gmail.send';
export const gmailId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
export const maxReplyLength = 10000;
export const replyRequest = z.strictObject({
  id: gmailId,
  requestId: z.uuid(),
  text: z.string().max(maxReplyLength).trim().min(1).refine(value => !value.includes('\0')),
});

type Header = { name:string; value:string };

function singleMailbox(value: string) {
  // Gmail supplies the display header. Send only to one unambiguous mailbox.
  const named = /^(?:"(?:[^"\\]|\\.)*"|[^<>@,;"]*)\s*<([^<>]+)>$/.exec(value);
  const address = named?.[1]?.trim() ?? value;
  return z.email().max(254).safeParse(address).success ? address : null;
}

const messageIdentifier = /<[^\s<>@]+@[^\s<>@]+>/g;

export function replyTarget(threadId: unknown, headers: Header[] = []) {
  const thread = gmailId.safeParse(threadId);
  const get = (name: string) => {
    const values = headers.filter(header => header.name.toLowerCase() === name);
    if (values.length === 0) return undefined;
    if (values.length > 1) return null;
    const value = values[0].value.replace(/\r?\n[ \t]+/g, ' ').trim();
    return /[\u0000-\u001f\u007f]/.test(value) ? null : value;
  };
  const messageId = get('message-id');
  const replyTo = get('reply-to');
  const to = typeof replyTo === 'string' ? singleMailbox(replyTo)
    : replyTo === undefined ? singleMailbox(get('from') ?? '') : null;
  const subject = get('subject');
  if (!thread.success || !messageId || messageId.length > 240 ||
    messageId.match(messageIdentifier)?.[0] !== messageId || !to || subject === null || (subject?.length ?? 0) > 880)
    return null;
  const previous = (get('references')?.match(messageIdentifier) ?? []).filter(id => id.length <= 240 && id !== messageId);
  return { to, threadId:thread.data, subject:subject ?? '', messageId, references:[...previous.slice(-8),messageId] };
}

// Keep UTF-8 encoded words below RFC 2047's 75-character limit, without splitting Unicode characters.
function mimeSubject(value: string) {
  if (/^[\x20-\x7e]*$/.test(value)) return value;
  const words:string[] = [];
  let chunk = '';
  for (const char of value) {
    if (Buffer.byteLength(chunk + char) > 42) {
      words.push(chunk);
      chunk = '';
    }
    chunk += char;
  }
  if (chunk) words.push(chunk);
  return words.map(word => '=?UTF-8?B?' + Buffer.from(word).toString('base64') + '?=').join('\r\n ');
}

export function replyMime(sender: string, target: NonNullable<ReturnType<typeof replyTarget>>, text: string) {
  if (singleMailbox(sender) !== sender) throw new Error('Invalid Gmail mailbox');
  const encoded = Buffer.from(text.replace(/\r\n?|\n/g,'\r\n')).toString('base64');
  return Buffer.from([
    'From: ' + sender,
    'To: ' + target.to,
    'Subject: ' + mimeSubject(target.subject),
    'In-Reply-To: ' + target.messageId,
    'References: ' + target.references.join('\r\n '),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    ...(encoded.match(/.{1,76}/g) ?? []),
    '',
  ].join('\r\n')).toString('base64url');
}
