import { getDb } from '@/lib/db';
import { GmailError } from '@/modules/gmail/google';
import { replyRequest } from '@/modules/gmail/reply';
import { failure, grant, noStore, owner } from '@/modules/gmail/server';

const definitiveFailures = ['GMAIL_SEND_PERMISSION','GMAIL_SEND_REJECTED','GMAIL_LIMIT'];

export async function POST(request: Request) {
  if (Number(request.headers.get('content-length')) > 65536) return failure(new GmailError('GMAIL_REPLY_INPUT',413));
  const user = await owner(request);
  if (user.denied) return user.denied;
  try {
    const input = replyRequest.safeParse(await request.json().catch(()=>null));
    if (!input.success) throw new GmailError('GMAIL_REPLY_INPUT',400);
    const {id,text,requestId} = input.data;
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
    const reply = await gmail.prepareReply(id,user.email,text);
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
    return Response.json({result},{headers:noStore});
  } catch (error) { return failure(error); }
}
