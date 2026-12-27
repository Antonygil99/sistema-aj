import 'server-only';
import { createHash } from 'node:crypto';
import { authenticate } from '@/lib/api';
import { getDb } from '@/lib/db';
import { getAuth } from '@/lib/auth';
import { gmailClient, GmailError, gmailScope } from './google';
import { gmailSendScope } from './reply';

export function hasGmailSend(scope:string | null | undefined) {
  return scope?.split(/[\s,]+/).includes(gmailSendScope) === true;
}

export const noStore = { 'Cache-Control':'private, no-store', 'Referrer-Policy':'no-referrer' };
export function failure(error: unknown) {
  const known = error instanceof GmailError ? error : new GmailError('GMAIL_UNAVAILABLE',503);
  return Response.json({ error: known.code }, { status: known.status, headers: noStore });
}
export const nonce = (value: string) => createHash('sha256').update(value).digest('hex');

export async function owner(request: Request) {
  const auth = await authenticate(request,'ADMIN');
  if (auth.denied) return { denied: auth.denied };
  const { id, email, role, name, productLines } = auth.actor;
  // The tab guard detects account changes. Only the authenticated session supplies the owner.
  if (!id || !email || (request.method !== 'GET' && request.headers.get('X-AJ-User') !== id))
    return { denied: failure(new GmailError('SESSION_REQUIRED',403)) };
  return { id, email, role, name, productLines };
}

export async function grant(request: Pick<Request, 'headers' | 'signal'>, userId: string, accountId?: string) {
  const account = await getDb().authAccount.findFirst({
    where: { userId, providerId:'google', ...(accountId ? { id:accountId } : {}) },
    select: { id:true, scope:true, refreshToken:true, refreshTokenExpiresAt:true },
  });
  if (!account?.scope?.split(/[\s,]+/).includes(gmailScope) || !account.refreshToken ||
      (account.refreshTokenExpiresAt && account.refreshTokenExpiresAt <= new Date()))
    throw new GmailError('GMAIL_RECONNECT');
  try {
    const token = await getAuth()!.api.getAccessToken({ headers:request.headers, body:{ accountId:account.id } });
    if (!token.accessToken || (token.accessTokenExpiresAt && new Date(token.accessTokenExpiresAt) <= new Date())) throw new GmailError('GMAIL_RECONNECT');
    return { accountId:account.id, canSend:hasGmailSend(account.scope), gmail:gmailClient(token.accessToken,request.signal) };
  } catch { throw new GmailError('GMAIL_RECONNECT'); }
}
