export const localAttachmentBytes = 3 * 1024 * 1024;
export const totalReplyFileBytes = 15 * 1024 * 1024;
export const maxReplyFiles = 10;
export const replyFileTypes = ['application/pdf','image/jpeg','image/png','image/webp'] as const;
export const draftIntents = {
  followup:'Seguimiento',
  policy:'Entrega de póliza',
  receipt:'Envío de recibos',
} as const;
export type DraftIntent = keyof typeof draftIntents;
export type ReplyDocument = {
  id:string; name:string; kind:'POLICY_COVER'|'PAYMENT_RECEIPT'; policyId:string; policyNumber:string; clientName:string; clientId:string;
};

export function attachmentSummary(docs:ReplyDocument[]){
  if(!docs.length)return '';
  const covers=docs.filter(d=>d.kind==='POLICY_COVER').length;
  const receipts=docs.length-covers;
  const detail=[covers&&(covers===1?'1 carátula':covers+' carátulas'),receipts&&(receipts===1?'1 recibo':receipts+' recibos')].filter(Boolean).join(' y ');
  return '**'+(docs.length===1?'Adjunto':'Adjuntos')+'** · '+detail;
}
