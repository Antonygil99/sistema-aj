import 'server-only';

import { GetObjectCommand } from '@aws-sdk/client-s3';
import type { Actor } from '@/lib/api';
import { getAreaDb } from '@/modules/areas/db';
import { getR2 } from '@/integrations/r2/server';
import { deliverableWhere } from '@/modules/documentos/delivery';
import { boundedFormData, FileError, IMAGE_TYPES, isManagedKey, validateFile } from '@/modules/documentos/file-policy';
import { inlineImageIds } from '@/modules/email/rich-text';
import { GmailError } from './google';
import { replyRequest, type ReplyFile } from './reply';
import { localAttachmentBytes, maxReplyFiles, replyFileTypes, totalReplyFileBytes, type ReplyDocument } from './reply-options';

function inputError() { return new GmailError('GMAIL_FILES_INVALID',422); }
function sizeError() { return new GmailError('GMAIL_FILES_TOO_LARGE',413); }

export async function parseReply(request:Request) {
  const multipart = request.headers.get('content-type')?.startsWith('multipart/form-data;') === true;
  const limit = multipart ? localAttachmentBytes + 80 * 1024 : 65536;
  if (Number(request.headers.get('content-length')) > limit) throw sizeError();
  let data:unknown;
  let entries:FormDataEntryValue[]=[];
  if (multipart) {
    const form = await boundedFormData(request,limit).catch(error=>{
      if (error instanceof FileError && error.code === 'FILE_SIZE_INVALID') throw sizeError();
      throw inputError();
    });
    const envelope = form.get('payload');
    try { data = typeof envelope === 'string' ? JSON.parse(envelope) : null; }
    catch { throw inputError(); }
    entries = form.getAll('attachment');
  } else data = await request.json().catch(()=>null);
  const parsed = replyRequest.safeParse(data);
  if (!parsed.success) throw new GmailError('GMAIL_REPLY_INPUT',400);
  const input = parsed.data;
  const imageIds = input.rich ? inlineImageIds(input.text) : new Set<string>();
  if (entries.length !== input.files.length || entries.length + input.documentIds.length > maxReplyFiles ||
      new Set(input.files.map(file=>file.id)).size !== input.files.length ||
      new Set(input.documentIds).size !== input.documentIds.length ||
      !entries.every(file=>file instanceof File))
    throw inputError();

  const localBytes = entries.reduce((total,file)=>total+(file instanceof File?file.size:0),0);
  if (localBytes > localAttachmentBytes) throw sizeError();
  const expectedImages = new Set(input.files.filter(file=>file.inline).map(file=>file.id));
  if (expectedImages.size !== imageIds.size || [...imageIds].some(id=>!expectedImages.has(id))) throw inputError();
  const files = await Promise.all(entries.map(async (entry,index)=>{
    const file = entry as File;
    const descriptor = input.files[index];
    if (!replyFileTypes.some(type=>type===file.type) || (descriptor.inline&&!IMAGE_TYPES.has(file.type))) throw inputError();
    const bytes = new Uint8Array(await file.arrayBuffer());
    try {
      const checked = validateFile(file.name,file.type,bytes);
      return {name:checked.name,mimeType:checked.mimeType,bytes,inlineId:descriptor.inline?descriptor.id:undefined};
    } catch { throw inputError(); }
  }));
  return {...input,files};
}

type ReviewedDocument = ReplyDocument & {storageKey:string;mimeType:string};

// A verified recipient and the policy owner must both match before a reviewed file is selectable.
export async function reviewedReplyDocuments(actor:Actor, recipient:string, ids?:string[],caseId?:string) {
  const db = getAreaDb(actor);
  const policy = {
    ...deliverableWhere().policy,
    ...(caseId?{id:caseId,status:'ACTIVE' as const}:{}),
    ownerEmail:actor.email ?? '__no_identity__',
    client:{archivedAt:null,OR:[
      {email:{equals:recipient,mode:'insensitive' as const}},
      {contacts:{some:{email:{equals:recipient,mode:'insensitive' as const}}}},
    ]},
  };
  const rows = await db.document.findMany({
    where:{...deliverableWhere(),policy,...(ids ? {id:{in:ids}} : {})},
    orderBy:{updatedAt:'desc'}, take:ids?.length ?? 50,
    select:{id:true,name:true,deliveryKind:true,storageKey:true,mimeType:true,
      policy:{select:{id:true,number:true,client:{select:{id:true,name:true}}}}},
  });
  return rows.flatMap<ReviewedDocument>(row=>{
    if(!row.policy || !isManagedKey(row.storageKey) ||
      (row.deliveryKind!=='POLICY_COVER'&&row.deliveryKind!=='PAYMENT_RECEIPT'))return [];
    return [{id:row.id,name:row.name,kind:row.deliveryKind,policyId:row.policy.id,policyNumber:row.policy.number,
      clientName:row.policy.client.name,clientId:row.policy.client.id,storageKey:row.storageKey,mimeType:row.mimeType}];
  });
}
export function publicReplyDocument(document:ReviewedDocument):ReplyDocument {
  const {id,name,kind,policyId,policyNumber,clientName,clientId} = document;
  return {id,name,kind,policyId,policyNumber,clientName,clientId};
}

export async function loadReviewedReplyFiles(actor:Actor,recipient:string,ids:string[],local:ReplyFile[],caseId?:string) {
  if (!ids.length) return local;
  const approved = await reviewedReplyDocuments(actor,recipient,ids,caseId);
  if (approved.length!==ids.length || new Set(approved.map(doc=>doc.clientId)).size!==1)
    throw new GmailError('GMAIL_DOCUMENT_NOT_ALLOWED',422);
  const storage = getR2();
  const files = [...local];
  let total = local.reduce((sum,file)=>sum+file.bytes.byteLength,0);
  for (const id of ids) {
    const doc = approved.find(file=>file.id===id)!;
    try {
      const source = await storage.client.send(new GetObjectCommand({Bucket:storage.bucket,Key:doc.storageKey}),{abortSignal:AbortSignal.timeout(10000)});
      if (!source.Body || !source.ContentLength || total+source.ContentLength>totalReplyFileBytes) {
        (source.Body as {destroy?:()=>void}|undefined)?.destroy?.();
        throw sizeError();
      }
      const bytes = await source.Body.transformToByteArray();
      total += bytes.byteLength;
      if (total>totalReplyFileBytes) throw sizeError();
      const verified = validateFile(doc.name,doc.mimeType,bytes);
      files.push({name:verified.name,mimeType:verified.mimeType,bytes});
    } catch (error) {
      if (error instanceof GmailError) throw error;
      throw new GmailError('GMAIL_DOCUMENT_UNAVAILABLE',502);
    }
  }
  return files;
}
