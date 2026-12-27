import { configureCrew, configSchema, crewOwner, crewState } from '@/agents/crew-server';
import { failure, noStore } from '@/modules/gmail/server';
import { GmailError } from '@/modules/gmail/google';

export async function POST(request:Request){
  try{
    const actor=await crewOwner(request);
    if(actor instanceof Response)return actor;
    const input=configSchema.safeParse(await request.json().catch(()=>null));
    if(!input.success)throw new GmailError('CREW_INVALID',400);
    await configureCrew(actor.id,input.data);
    return Response.json(await crewState(actor.id),{headers:noStore});
  }catch(error){return failure(error);}
}
