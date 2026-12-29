import { z } from 'zod';
import { crewOwner } from '@/agents/crew-server';
import { quoteFileLink } from '@/agents/quote-portals-server';
import { GmailError } from '@/modules/gmail/google';
import { failure, noStore } from '@/modules/gmail/server';

export async function GET(request:Request,{params}:{params:Promise<{prospectId:string;fileId:string}>}) {
  try{
    const actor=await crewOwner(request);
    if(actor instanceof Response)return actor;
    const {prospectId,fileId}=await params;
    if(!z.uuid().safeParse(fileId).success)throw new GmailError('CLEO_FILE_NOT_FOUND',404);
    const url=await quoteFileLink(actor,prospectId,fileId);
    return new Response(null,{status:303,headers:{...noStore,Location:url}});
  }catch(error){return failure(error);}
}
