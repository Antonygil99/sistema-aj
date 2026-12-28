import 'server-only';

import { reserveDraft, settleDraft, maxOutput, pilotModel, type Meter } from '@/agents/pilot-budget';
import type { Profile } from '@/agents/crew';
import OpenAI from 'openai';
import { GmailError } from './google';
import { draftIntents, type DraftIntent, type ReplyDocument } from './reply-options';

export const replyDraftAvailable = () => Boolean(process.env.OPENAI_API_KEY?.trim());

export function suggestedDocuments(intent:DraftIntent, candidates:ReplyDocument[], chosen:string[]) {
  if (chosen.length) {
    const selected = chosen.flatMap(id=>candidates.filter(document=>document.id===id));
    if (selected.length!==chosen.length || new Set(selected.map(doc=>doc.clientId)).size>1)
      throw new GmailError('GMAIL_DOCUMENT_NOT_ALLOWED',422);
    return selected;
  }
  if(intent==='followup' || new Set(candidates.map(doc=>doc.policyId)).size!==1)return [];
  const kind = intent==='policy'?'POLICY_COVER':'PAYMENT_RECEIPT';
  return candidates.filter(document=>document.kind===kind).slice(0,1);
}

export async function draftWithOpenAI(intent:DraftIntent, selected:ReplyDocument[], signal:AbortSignal, meter:Meter, style?:{
  tone:Profile['tone'];days?:number;onUsage?:(usage:{input_tokens:number;output_tokens:number})=>void;
}) {
  if (!replyDraftAvailable()) throw new GmailError('GMAIL_AI_UNAVAILABLE',503);
  const provider = new OpenAI({apiKey:process.env.OPENAI_API_KEY,maxRetries:0,timeout:20000});
  // The model receives the chosen purpose and types/counts only. Gmail and case data stay in AJ.
  const counts = {
    polizas:selected.filter(item=>item.kind==='POLICY_COVER').length,
    recibos:selected.filter(item=>item.kind==='PAYMENT_RECEIPT').length,
  };
  const instructions='Redacta un borrador breve y cordial en español de México para un corredor de seguros. Da solo el cuerpo. Puedes usar negritas con **texto**, cursiva y listas con "- ". Evita enlaces, imágenes, datos inventados, nombres, cantidades, fechas y confirmaciones de cobertura o pago. Menciona adjuntos solamente si el contador permite hacerlo. Si falta un documento, evita prometer que fue incluido. En seguimientos pregunta si necesita ayuda con su póliza.';
  const prompt=style ? 'Redacta solo una introducción de una o dos frases, en primera persona singular y español de México. Sin formato, saludo, firma, enlaces, cifras, nombres ni punto y coma. El CRM añade los datos, adjuntos, preguntas y despedida. No confirmes cobertura, pago o emisión. En una entrega invita a revisar los datos de la carátula. Para recibos invita a revisar las fechas. En seguimiento, retoma el contacto sin afirmar que recibió o leyó nada. '+
    (style.tone==='Formal'?'Dirígete al cliente de usted.':'Tutea al cliente en todo momento. Usa «te» y «tu póliza».') : instructions;
  const input=JSON.stringify({proposito:draftIntents[intent],adjuntos:counts,...(style?{tono:style.tone,seguimientoDias:style.days}:{})});
  // Only fixed strings, small counts and enums. Leave more than 2K tokens for message framing.
  if(Buffer.byteLength(prompt+input)>1800)throw new GmailError('GMAIL_AI_UNAVAILABLE',503);
  const run=await reserveDraft(meter);
  let usage, done=false;
  try {
    const response = await provider.responses.create({
      model:pilotModel,store:false,service_tier:'default',max_output_tokens:maxOutput,reasoning:{effort:'low'},
      instructions:prompt,input,
    },{signal});
    usage=response.usage;
    if(usage)style?.onUsage?.(usage);
    const text = response.output_text?.trim();
    if (response.status !== 'completed' || !text || text.length>3000 || /https?:\/\/|\]\(/i.test(text)) throw new Error('invalid draft');
    done=true;
    return text;
  } catch { throw new GmailError('GMAIL_AI_UNAVAILABLE',503); }
  finally {await settleDraft(run.id,done?'DONE':'ERROR',usage);}
}
