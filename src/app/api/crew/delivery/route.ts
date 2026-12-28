import { z } from 'zod';
import { crewOwner, deliveryAccess } from '@/agents/crew-server';
import { caseDetails, demoDelivery, prepareDelivery, queue, searchThreads } from '@/agents/crew-delivery';
import { queueKinds } from '@/agents/crew';
import { GmailError } from '@/modules/gmail/google';
import { failure, noStore } from '@/modules/gmail/server';

const caseId=z.string().min(1).max(100);
const recipient=z.email().max(254);
const inputSchema=z.discriminatedUnion('action',[
  z.strictObject({action:z.literal('queue'),kind:z.enum(queueKinds),query:z.string().trim().max(100).default(''),offset:z.int().min(0).max(10000).default(0)}),
  z.strictObject({action:z.literal('case'),caseId}),
  z.strictObject({action:z.literal('threads'),caseId,recipient}),
  z.strictObject({action:z.literal('draft'),caseId,recipient,intent:z.enum(['followup','policy','receipt']),selected:z.array(caseId).max(10)}),
  z.strictObject({action:z.literal('demo')}),
]);
export async function POST(request:Request){
  try{
    const actor=await crewOwner(request);
    if(actor instanceof Response)return actor;
    const data=inputSchema.safeParse(await request.json().catch(()=>null));
    if(!data.success)throw new GmailError('CREW_INVALID',400);
    const input=data.data;
    const profile=await deliveryAccess(actor.id);
    const ok=(value:unknown)=>Response.json(value,{headers:noStore});
    switch(input.action){
      case 'queue':return ok(await queue(actor,profile,input.kind,input.query,input.offset));
      case 'case':return ok(await caseDetails(actor,profile,input.caseId));
      case 'threads':return ok(await searchThreads(actor,profile,request,input.caseId,input.recipient));
      case 'draft':return ok(await prepareDelivery(actor,profile,request.signal,input));
      case 'demo':{
        const demo=await demoDelivery(actor,profile,request.signal);
        return ok({...demo,text:demo.versions[0].text}); // Also support already-open tabs.
      }
    }
  }catch(error){return failure(error);}
}
