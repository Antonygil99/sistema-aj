import { deliveryAccess, pilotAllowed } from '@/agents/crew-server';
import { caseDetails, checkRecipient, selectedFiles, subjectFor } from '@/agents/crew-delivery';
import { recordEvent } from '@/modules/events';
import { getDb } from '@/lib/db';
import { GmailError } from '@/modules/gmail/google';
import { replyMime } from '@/modules/gmail/reply';
import { loadReviewedReplyFiles, parseReply } from '@/modules/gmail/reply-files';
import { failure, grant, noStore, owner } from '@/modules/gmail/server';

const definitiveFailures = ['GMAIL_SEND_PERMISSION','GMAIL_SEND_REJECTED','GMAIL_LIMIT'];

export async function POST(request: Request) {
  const user = await owner(request);
  if (user.denied) return user.denied;
  try {
    const {id,text,requestId,rich,files,documentIds,verifiedDocuments,delivery} = await parseReply(request);
    if (documentIds.length && !verifiedDocuments) throw new GmailError('GMAIL_DOCUMENT_CONFIRM',422);
    const db = getDb();
    const link = await db.gmailConnection.findUnique({where:{userId:user.id},select:{accountId:true}});
    if (!link?.accountId) throw new GmailError('GMAIL_DISCONNECTED');

    const {gmail,canSend} = await grant(request,user.id,link.accountId);
    if (!canSend) throw new GmailError('GMAIL_SEND_PERMISSION',403);
    const key = {userId:user.id,requestId};
    const where = {userId_requestId:key};
    const previous = await db.gmailReplyAttempt.findUnique({where,select:{result:true}});
    if (previous) {
      if (previous.result) return Response.json({result:previous.result},{headers:noStore});
      throw new GmailError('GMAIL_SEND_UNKNOWN',409);
    }

    // Resolve the original in the same mailbox. The browser supplies neither recipient nor sender.
    if(delivery){
      if(!pilotAllowed(user)||files.length)throw new GmailError('CREW_FORBIDDEN',403);
      const profile=await deliveryAccess(user.id);
      if(!profile.gmail)throw new GmailError('CREW_FORBIDDEN',403);
      const info=await caseDetails(user,profile,delivery.caseId);
      checkRecipient(info,delivery.recipient);
      selectedFiles(info,profile,delivery.intent,documentIds);
      await gmail.verify(user.email);
    }
    const target = delivery?.newMessage ?
      {to:delivery.recipient,subject:subjectFor(delivery.intent),threadId:undefined} : await gmail.replyContext(id);
    if(delivery && target.to.toLowerCase()!==delivery.recipient.toLowerCase())
      throw new GmailError('CREW_RECIPIENT',422);
    const attachments = await loadReviewedReplyFiles(user,target.to,documentIds,files,delivery?.caseId);
    const reply = {threadId:target.threadId,raw:replyMime(user.email,target,{text,rich,files:attachments})};
    const currentLink = await db.gmailConnection.findUnique({where:{userId:user.id},select:{accountId:true}});
    if (currentLink?.accountId !== link.accountId) throw new GmailError('GMAIL_DISCONNECTED');
    const reservation = await db.gmailReplyAttempt.createMany({data:[key],skipDuplicates:true});
    if (!reservation.count) throw new GmailError('GMAIL_SEND_UNKNOWN',409);

    let result: Awaited<ReturnType<typeof gmail.sendReply>>;
    try { result = await gmail.sendReply(reply); }
    catch (error) {
      // A timeout may have happened after Gmail accepted the message. Keep the reservation.
      if (error instanceof GmailError && definitiveFailures.includes(error.code))
        await db.gmailReplyAttempt.delete({where}).catch(()=>undefined);
      throw error;
    }
    // The reservation still prevents a duplicate if the outcome cannot be saved.
    await db.gmailReplyAttempt.update({where,data:{result}}).catch(()=>undefined);
    if(delivery)await recordEvent(user,'emailed','entregas',delivery.caseId,subjectFor(delivery.intent),
      {channel:'gmail',attachments:documentIds.length,result}).catch(()=>undefined);
    return Response.json({result},{headers:noStore});
  } catch (error) { return failure(error); }
}
