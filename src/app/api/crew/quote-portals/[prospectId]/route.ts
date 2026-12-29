import { crewOwner, requireCleo } from '@/agents/crew-server';
import { portalStart } from '@/agents/quote-portals';
import { startPortalQuote } from '@/agents/quote-portals-server';
import { GmailError } from '@/modules/gmail/google';
import { failure, noStore } from '@/modules/gmail/server';

export async function POST(request:Request,{params}:{params:Promise<{prospectId:string}>}) {
  try{
    const actor=await crewOwner(request);
    if(actor instanceof Response)return actor;
    await requireCleo(actor.id);
    const input=portalStart.safeParse(await request.json().catch(()=>null));
    if(!input.success)throw new GmailError('CREW_INVALID',400);
    const {prospectId}=await params;
    return Response.json(await startPortalQuote(actor,prospectId,input.data.accountId,input.data.requestId),{headers:noStore});
  }catch(error){return failure(error);}
}
