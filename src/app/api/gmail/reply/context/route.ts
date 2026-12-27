import { z } from 'zod';
import { getDb } from '@/lib/db';
import { GmailError } from '@/modules/gmail/google';
import { gmailId } from '@/modules/gmail/reply';
import { failure, grant, noStore, owner } from '@/modules/gmail/server';
import { publicReplyDocument, reviewedReplyDocuments } from '@/modules/gmail/reply-files';
import { draftWithOpenAI, replyDraftAvailable, suggestedDocuments } from '@/modules/gmail/reply-draft';

const inputSchema = z.strictObject({
  id:gmailId,
  draft:z.enum(['followup','policy','receipt']).optional(),
  selected:z.array(z.string().min(1).max(100)).max(10).default([]),
});

export async function POST(request:Request) {
  const user = await owner(request);
  if (user.denied) return user.denied;
  try {
    const input = inputSchema.safeParse(await request.json().catch(()=>null));
    if (!input.success) throw new GmailError('GMAIL_REPLY_INPUT',400);
    const link = await getDb().gmailConnection.findUnique({where:{userId:user.id},select:{accountId:true}});
    if (!link?.accountId) throw new GmailError('GMAIL_DISCONNECTED');
    const {gmail,canSend} = await grant(request,user.id,link.accountId);
    if (!canSend) throw new GmailError('GMAIL_SEND_PERMISSION',403);
    const {to} = await gmail.replyContext(input.data.id);
    const documents = (await reviewedReplyDocuments(user,to)).map(publicReplyDocument);
    if (!input.data.draft) return Response.json({documents,canDraft:replyDraftAvailable()},{headers:noStore});

    const selected = suggestedDocuments(input.data.draft,documents,[...new Set(input.data.selected)]);
    const text = await draftWithOpenAI(input.data.draft,selected,request.signal,{userId:user.id,purpose:'gmail-'+input.data.draft});
    return Response.json({text,documentIds:selected.map(document=>document.id),documents},{headers:noStore});
  } catch (error) { return failure(error); }
}
