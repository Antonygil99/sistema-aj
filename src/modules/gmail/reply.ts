import { randomUUID } from 'node:crypto';
import { renderRichText, plainRichText } from '../email/rich-text';
import { z } from 'zod';

export const gmailSendScope = 'https://www.googleapis.com/auth/gmail.send';
export const gmailId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
export const maxReplyLength = 10000;
export const replyRequest = z.strictObject({
  id: gmailId,
  delivery:z.strictObject({
    caseId:z.string().min(1).max(100),recipient:z.email().max(254),
    intent:z.enum(['policy','receipt','followup']),newMessage:z.boolean(),confirmed:z.literal(true),
  }).optional(),
  requestId: z.uuid(),
  text: z.string().max(maxReplyLength).trim().min(1).refine(value => !value.includes('\0')),
  rich: z.boolean().optional(),
  files: z.array(z.strictObject({id:z.uuid(), inline:z.boolean()})).max(10).default([]),
  documentIds: z.array(z.string().min(1).max(100)).max(10).default([]),
  verifiedDocuments:z.literal(true).optional(),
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

export type ReplyFile = { name:string; mimeType:string; bytes:Uint8Array; inlineId?:string };
export type ReplyContent = { text:string; rich?:boolean; files?:ReplyFile[] };
const crlf = '\r\n';

function mimePart(headers:string[],bytes:Uint8Array|string) {
  const encoded = (typeof bytes==='string'?Buffer.from(bytes.replace(/\r\n?|\n/g,crlf)):Buffer.from(bytes)).toString('base64');
  return [...headers,'Content-Transfer-Encoding: base64','',...(encoded.match(/.{1,76}/g)??[]),''].join(crlf);
}

function multipart(subtype:'alternative'|'mixed'|'related', parts:string[]) {
  const boundary = 'aj-' + randomUUID();
  return [
    'Content-Type: multipart/'+subtype+'; boundary="'+boundary+'"','',
    ...parts.flatMap(part=>['--'+boundary,part.trimEnd()]), '--'+boundary+'--','',
  ].join(crlf);
}

function filenameParameters(name:string) {
  const fallback = name.replace(/[^A-Za-z0-9 _.-]/g,'_').slice(0,100);
  // Fold extended UTF-8 filenames without splitting percent escapes.
  const bytes = Array.from(Buffer.from(name),byte=>'%'+byte.toString(16).padStart(2,'0'));
  const values:string[] = [];
  for(let offset=0;offset<bytes.length;offset+=15) values.push(bytes.slice(offset,offset+15).join(''));
  return '; filename="'+fallback+'"' + values.map((value,index)=>';\r\n filename*'+index+'*='+(index===0?"UTF-8''":'')+value).join('');
}

function filePart(file:ReplyFile) {
  const inline = Boolean(file.inlineId);
  return mimePart([
    'Content-Type: '+file.mimeType,
    'Content-Disposition: '+(inline?'inline':'attachment')+filenameParameters(file.name),
    ...(inline?['Content-ID: <'+file.inlineId+'@sistema-aj>']:[]),
  ],file.bytes);
}

export function replyMime(sender: string, target: NonNullable<ReturnType<typeof replyTarget>> | {to:string;subject:string}, content: string|ReplyContent) {
  if (singleMailbox(sender) !== sender) throw new Error('Invalid Gmail mailbox');
  if(singleMailbox(target.to)!==target.to || /[\r\n]/.test(target.subject))throw new Error('Invalid email target');
  const draft = typeof content==='string'?{text:content}:content;
  const files = draft.files??[];
  const images = files.filter(file=>file.inlineId);
  const downloadable = files.filter(file=>!file.inlineId);
  const plain = mimePart(['Content-Type: text/plain; charset=UTF-8'],draft.rich?plainRichText(draft.text,true):draft.text);
  let message = plain;
  if(draft.rich){
    const map = Object.fromEntries(images.map(file=>[file.inlineId,'cid:'+file.inlineId+'@sistema-aj']));
    const html = mimePart(['Content-Type: text/html; charset=UTF-8'],renderRichText(draft.text,false,{buttons:true,images:map}));
    message = multipart('alternative',[plain,images.length?multipart('related',[html,...images.map(filePart)]):html]);
  }
  if(downloadable.length)message=multipart('mixed',[message,...downloadable.map(filePart)]);

  return Buffer.from([
    'From: ' + sender,
    'To: ' + target.to,
    'Subject: ' + mimeSubject(target.subject),
    ...('messageId' in target?['In-Reply-To: '+target.messageId,'References: '+target.references.join('\r\n ')]:[]),
    'MIME-Version: 1.0',
    message,
  ].join(crlf)).toString('base64url');
}
