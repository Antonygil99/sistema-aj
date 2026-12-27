import 'server-only';
import { getDb } from '@/lib/db';
import { GmailError } from '@/modules/gmail/google';
import { limitMicro, reserveMicro } from './crew';

export const budgetId='delivery-v1';
export const pilotModel='gpt-6-luna';
export const maxOutput=750;
type Usage={input_tokens:number;output_tokens:number};
// Standard text only, no tools, no retries. USD 0.10/0.50 per million tokens.
// Count cached tokens as full price and round each charge UP to a microdollar.
export function actualMicro(usage?:Usage){
  if (!usage || !Number.isSafeInteger(usage.input_tokens) || !Number.isSafeInteger(usage.output_tokens)
    || usage.input_tokens<=0 || usage.output_tokens<0) return reserveMicro;
  return Math.ceil((usage.input_tokens+5*usage.output_tokens)/10);
}
export type Meter={userId:string; purpose:string};
export async function reserveDraft(meter:Meter){
  return getDb().$transaction(async tx=>{
    const result=await tx.crewBudget.updateMany({where:{id:budgetId,used:{lte:limitMicro-reserveMicro}},data:{used:{increment:reserveMicro}}});
    if(result.count!==1)throw new GmailError('CREW_LIMIT',429);
    return tx.agentRun.create({data:{agent:budgetId,status:'RESERVED',input:{userId:meter.userId,purpose:meter.purpose,model:pilotModel,reservedMicro:reserveMicro}},select:{id:true}});
  });
}
// Unknown outcomes retain their full reservation, including timeouts and process interruptions.
export async function settleDraft(id:string,status:'DONE'|'ERROR',usage?:Usage){
  const cost=actualMicro(usage);
  await getDb().$transaction(async tx=>{
    const row=await tx.agentRun.updateMany({where:{id,status:'RESERVED',agent:budgetId},
      data:{status,output:{chargedMicro:cost,estimated:!usage,input:usage?.input_tokens??null,output:usage?.output_tokens??null}}});
    if(row.count!==1)return;
    if(cost>reserveMicro){
      await tx.crewBudget.update({where:{id:budgetId},data:{used:limitMicro}});
    }else if(cost<reserveMicro){
      await tx.crewBudget.updateMany({where:{id:budgetId,used:{gte:reserveMicro-cost}},data:{used:{decrement:reserveMicro-cost}}});
    }
  });
}
