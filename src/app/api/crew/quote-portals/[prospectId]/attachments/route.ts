import { z } from 'zod';
import { crewOwner, requireCleo } from '@/agents/crew-server';
import { attachPortalQuote } from '@/agents/quote-portals-server';
import { boundedFormData, FileError } from '@/modules/documentos/file-policy';
import { failure, noStore } from '@/modules/gmail/server';

export const maxDuration=30;
export async function POST(request:Request,{params}:{params:Promise<{prospectId:string}>}) {
  try{
    const actor=await crewOwner(request);
    if(actor instanceof Response)return actor;
    await requireCleo(actor.id);
    const form=await boundedFormData(request);
    if(form.getAll('attemptId').length!==1||form.getAll('file').length!==1||
      Array.from(form.keys()).some(key=>!['attemptId','file'].includes(key)))throw new FileError('FORM_INVALID',400);
    const attempt=z.uuid().safeParse(form.get('attemptId'));
    const file=form.get('file');
    if(!attempt.success||!(file instanceof File))throw new FileError('FORM_INVALID',400);
    const {prospectId}=await params;
    return Response.json(await attachPortalQuote(actor,prospectId,attempt.data,file),{status:201,headers:noStore});
  }catch(error){
    if(error instanceof FileError)return Response.json({error:error.code},{status:error.status,headers:noStore});
    return failure(error);
  }
}
