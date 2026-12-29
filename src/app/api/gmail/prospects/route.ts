import { crewOwner } from '@/agents/crew-server';
import { getDb } from '@/lib/db';
import { failure, grant, noStore } from '@/modules/gmail/server';
import { GmailError } from '@/modules/gmail/google';
import { quoteProspectInput } from '@/modules/gmail/quote-prospect';
import { linkQuoteProspect, quoteAssignees, requireQuoteIntake } from '@/modules/gmail/quote-prospect-server';

export async function GET(request:Request) {
  try {
    const actor=await crewOwner(request);
    if (actor instanceof Response) return actor;
    await requireQuoteIntake(actor.id);
    return Response.json({people:await quoteAssignees(actor)},{headers:noStore});
  } catch(error) { return failure(error); }
}

export async function POST(request:Request) {
  try {
    const actor=await crewOwner(request);
    if (actor instanceof Response) return actor;
    const parsed=quoteProspectInput.safeParse(await request.json().catch(()=>null));
    if (!parsed.success) throw new GmailError('CREW_QUOTE_INPUT',400);
    await requireQuoteIntake(actor.id);
    const link=await getDb().gmailConnection.findUnique({where:{userId:actor.id},select:{accountId:true}});
    if (!link?.accountId) throw new GmailError('GMAIL_DISCONNECTED');
    const {gmail}=await grant(request,actor.id,link.accountId);
    const letter=await gmail.open(parsed.data.messageId,true);
    const result=await linkQuoteProspect(actor,link.accountId,letter,parsed.data);
    return Response.json(result,{status:result.created?201:200,headers:noStore});
  } catch(error) { return failure(error); }
}
