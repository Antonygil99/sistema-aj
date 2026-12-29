import { z } from 'zod';
import { crewOwner, requireCleo } from '@/agents/crew-server';
import { currentPortalQuote } from '@/agents/quote-portals-server';
import { GmailError } from '@/modules/gmail/google';
import { failure, noStore } from '@/modules/gmail/server';

export async function GET(request:Request,{params}:{params:Promise<{prospectId:string;attemptId:string}>}) {
  try{
    const actor=await crewOwner(request);
    if(actor instanceof Response)return actor;
    await requireCleo(actor.id);
    const {prospectId,attemptId}=await params;
    if(!z.uuid().safeParse(attemptId).success)throw new GmailError('CLEO_ATTEMPT_NOT_FOUND',404);
    const url=await currentPortalQuote(actor,prospectId,attemptId);
    return new Response(null,{status:303,headers:{...noStore,Location:url}});
  }catch(error){return failure(error);}
}
