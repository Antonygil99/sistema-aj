import { Parser } from 'htmlparser2';
import { decodeHTML } from 'entities';
import { z } from 'zod';
import { gmailId as messageId, replyTarget } from './reply';

export const gmailScope = 'https://www.googleapis.com/auth/gmail.readonly';
export const inboxRequest = z.union([
  z.strictObject({ id: messageId }),
  z.strictObject({ prospectOrigin: messageId }),
  z.strictObject({ q: z.string().trim().max(256), pageToken: z.string().min(1).max(2048).optional() }),
]);

export class GmailError extends Error {
  constructor(readonly code: string, readonly status = 409) { super(code); }
}

type Part = {
  mimeType?: string; filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string; attachmentId?: string };
  parts?: Part[];
};
type Message = { id: string; threadId?: string; internalDate: string; labelIds?: string[]; snippet?: string; payload?: Part };
export type Summary = { id: string; from: string; subject: string; date: number; unread: boolean; snippet: string };
export type InboxPage = { messages: Summary[]; nextPageToken?: string };
export type Letter = Summary & { text: string; truncated: boolean; attachments: string[]; replyTo:string | null; threadId:string | null };

// Email templates often use nonbreaking spaces and invisible characters as padding.
function compactWhitespace(text: string) {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[\u034f\u200b\ufeff]/g, '')
    .replace(/^[\p{Zs}\t\u200c]*$/gmu, '')
    .replace(/[\p{Zs}\t\u200c]{3,}/gu, ' ')
    .replace(/[\p{Zs}\t]+(?=\n)/gu, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function asText(html: string) {
  let hidden = 0, out = '';
  const skip = new Set(['head','script','style','noscript','svg','template']);
  const parser = new Parser({
    onopentag(name) {
      if (skip.has(name)) hidden++;
      if (!hidden && ['br','div','p','tr','li','h1','h2','h3'].includes(name)) out += '\n';
    },
    onclosetag(name) { if (skip.has(name)) hidden--; },
    ontext(value) {
      if (!hidden) out += value.replace(/[ \t\n\r\f]+/g, ' ');
    },
  });
  parser.end(html);
  return compactWhitespace(out);
}

const htmlDocument = /^\s*(?:<\?xml\b[^>]*\?>\s*|<!--[\s\S]*?-->\s*)*(?:<!doctype\s+html\b|<(?:html|head|body)\b)/i;

function readablePlainText(text: string) {
  if (htmlDocument.test(text)) return asText(text);
  // Some senders escape an entire HTML document before labelling it as plain text.
  if (/^\s*&(?:lt|#0*60|#x0*3c);/i.test(text)) {
    const decoded = decodeHTML(text);
    if (htmlDocument.test(decoded)) return asText(decoded);
  }
  return compactWhitespace(text);
}

function body(payload?: Part) {
  const attachments: string[] = [];
  const plain: string[] = [], html: string[] = [];
  let remaining = 120000, truncated = false;
  function visit(part: Part, depth: number) {
    if (depth > 24) { truncated = true; return; }
    const disposition = part.headers?.find(h => h.name.toLowerCase() === 'content-disposition');
    if (part.filename || part.body?.attachmentId || /^attachment/i.test(disposition?.value ?? '')) {
      if (attachments.length < 50) attachments.push(part.filename?.slice(0,240) || 'Archivo adjunto');
      return;
    }
    if (part.mimeType?.startsWith('multipart/')) {
      part.parts?.forEach(child => visit(child, depth + 1));
      return;
    }
    if (!part.body?.data || !['text/plain','text/html'].includes(part.mimeType ?? '')) return;
    const isHtml = part.mimeType === 'text/html';
    if (isHtml && plain.length) return;
    const encoded = part.body.data;
    if (encoded.length > remaining * 2) truncated = true;
    const text = Buffer.from(encoded.slice(0,remaining * 2), 'base64url').toString('utf8');
    const value = isHtml ? asText(text) : readablePlainText(text);
    if (value.length > remaining) truncated = true;
    if (value && remaining) (isHtml ? html : plain).push(value.slice(0,remaining));
    remaining = Math.max(0,remaining - value.length);
  }
  if (payload) visit(payload,0);
  return { text: (plain.length ? plain : html).join('\n\n'), truncated, attachments };
}

function summary(message: Message, inInbox = true): Summary {
  if (inInbox&&!message.labelIds?.includes('INBOX')) throw new GmailError('NOT_IN_INBOX',404);
  const header = (key: string) => message.payload?.headers?.find(h => h.name.toLowerCase() === key)?.value?.slice(0,1000);
  return { id: messageId.parse(message.id), from: header('from') || 'Remitente desconocido',
    subject: header('subject') || '(Sin asunto)', date: Number(message.internalDate),
    unread: message.labelIds?.includes('UNREAD')??false, snippet: compactWhitespace(decodeHTML(message.snippet ?? '')).replace(/[\s\u200c]+/gu,' ').slice(0,350) };
}

export function gmailClient(token: string, signal?: AbortSignal, transport = fetch) {
  const deadline = AbortSignal.timeout(20000);
  const abort = signal ? AbortSignal.any([signal,deadline]) : deadline;
  async function read<T>(path: string, params: URLSearchParams): Promise<T> {
    const response = await transport('https://gmail.googleapis.com/gmail/v1/users/me/' + path + '?' + params, {
      headers: { Authorization: 'Bearer ' + token }, signal: abort, cache: 'no-store', redirect: 'error',
    }).catch(() => { throw new GmailError('GMAIL_UNAVAILABLE',503); });
    if (!response.ok) {
      const error = (await response.json().catch(() => null))?.error;
      const reason = error?.errors?.[0]?.reason;
      if (response.status === 404) throw new GmailError('NOT_IN_INBOX',404);
      if (response.status === 429 || ['rateLimitExceeded','userRateLimitExceeded','quotaExceeded'].includes(reason)) throw new GmailError('GMAIL_LIMIT',429);
      if (reason === 'accessNotConfigured' || error?.details?.[0]?.reason === 'SERVICE_DISABLED') throw new GmailError('GMAIL_DISABLED',503);
      if ([401,403].includes(response.status)) throw new GmailError('GMAIL_RECONNECT');
      if (response.status === 400) throw new GmailError('GMAIL_QUERY',400);
      throw new GmailError('GMAIL_UNAVAILABLE',503);
    }
    return response.json() as Promise<T>;
  }
  async function original(id:string, full:boolean) {
    const params = new URLSearchParams({
      format:full ? 'full' : 'metadata',
      fields:full ? 'id,threadId,labelIds,internalDate,snippet,payload' : 'threadId,labelIds,payload(headers)',
    });
    if (!full) for (const name of ['From','Reply-To','Subject','Message-ID','References']) params.append('metadataHeaders',name);
    return read<Message>('messages/' + messageId.parse(id),params);
  }
  const metadata = 'id,labelIds,internalDate,snippet,payload(headers)';
  return {
    async verify(email: string) {
      const profile = await read<{emailAddress:string}>('profile',new URLSearchParams({fields:'emailAddress'}));
      if (profile.emailAddress?.toLowerCase() !== email.toLowerCase()) throw new GmailError('GMAIL_MISMATCH');
    },
    async list(q: string, pageToken?: string, limit = 15): Promise<InboxPage> {
      const params = new URLSearchParams({ labelIds: 'INBOX', maxResults: String(limit), fields:'messages(id),nextPageToken' });
      if (q) params.set('q',q);
      if (pageToken) params.set('pageToken',pageToken);
      const page = await read<{messages?: {id:string}[]; nextPageToken?:string}>('messages',params);
      const ids = page.messages ?? [];
      const messages: Summary[] = [];
      for (let i = 0; i < ids.length; i += 5) {
        const batch = await Promise.all(ids.slice(i,i+5).map(async ({id}) => {
          const query = new URLSearchParams({format:'metadata',fields:metadata});
          query.append('metadataHeaders','From');
          query.append('metadataHeaders','Subject');
          try { return summary(await read<Message>('messages/' + messageId.parse(id), query)); }
          catch (error) { if (error instanceof GmailError && error.status === 404) return null; throw error; }
        }));
        for (const row of batch) if (row) messages.push(row);
      }
      return { messages, nextPageToken: page.nextPageToken };
    },
    async open(id: string, inInbox = true): Promise<Letter> {
      const message = await original(id,true);
      return { ...summary(message,inInbox), ...body(message.payload),
        replyTo:replyTarget(message.threadId,message.payload?.headers)?.to ?? null,
        threadId:messageId.safeParse(message.threadId).data ?? null,
      };
    },
    async replyContext(id:string) {
      const message = await original(id,false);
      if (!message.labelIds?.includes('INBOX')) throw new GmailError('NOT_IN_INBOX',404);
      const target = replyTarget(message.threadId,message.payload?.headers);
      if (!target) throw new GmailError('GMAIL_REPLY_UNAVAILABLE',422);
      return target;
    },
    async sendReply(reply:{threadId?:string;raw:string}):Promise<'sent'|'thread_unconfirmed'> {
      const response = await transport('https://gmail.googleapis.com/gmail/v1/users/me/messages/send?fields=id%2CthreadId',{
        method:'POST', headers:{Authorization:'Bearer ' + token,'Content-Type':'application/json'},
        body:JSON.stringify(reply), signal:AbortSignal.timeout(15000),cache:'no-store',redirect:'error',
      }).catch(()=>{throw new GmailError('GMAIL_SEND_UNKNOWN',502);});
      if (response.status === 429) throw new GmailError('GMAIL_LIMIT',429);
      if ([401,403].includes(response.status)) {
        const reason = (await response.json().catch(()=>null))?.error?.errors?.[0]?.reason;
        if (['rateLimitExceeded','userRateLimitExceeded','quotaExceeded'].includes(reason)) throw new GmailError('GMAIL_LIMIT',429);
        throw new GmailError('GMAIL_SEND_PERMISSION',403);
      }
      if ([400,404,422].includes(response.status)) throw new GmailError('GMAIL_SEND_REJECTED',422);
      if (!response.ok) throw new GmailError('GMAIL_SEND_UNKNOWN',502);
      const sent = z.object({id:messageId,threadId:messageId}).safeParse(await response.json().catch(()=>null));
      return sent.success && (!reply.threadId || sent.data.threadId === reply.threadId) ? 'sent' : 'thread_unconfirmed';
    },
  };
}
