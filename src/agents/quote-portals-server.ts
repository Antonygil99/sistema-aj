import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import type { Prisma } from '@/generated/prisma/client';
import { getDb } from '@/lib/db';
import { getR2 } from '@/integrations/r2/server';
import { FileError, validateFile } from '@/modules/documentos/file-policy';
import { GmailError } from '@/modules/gmail/google';
import { scopedWhere } from '@/modules/areas/policy';
import { quoteIntake } from './crew';
import type { CrewActor } from './crew-server';
import { portalAddress, quoteFileLimit } from './quote-portals';

const attemptSelect={
  id:true,accountId:true,userId:true,insurerName:true,portalLabel:true,portalHost:true,createdAt:true,
  files:{select:{id:true,name:true,createdAt:true},orderBy:{createdAt:'asc'}},
} as const;

export async function quoteProspect(actor:CrewActor,id:string,db:Prisma.TransactionClient=getDb()) {
  const prospect=await db.prospect.findFirst({
    where:scopedWhere('prospectos',{id,ownerEmail:actor.email},actor),
    select:{id:true,name:true,line:true,archivedAt:true,createdAt:true,clientId:true,convertedClientId:true,
      gmailSource:{select:{userId:true}}},
  });
  if(!prospect)throw new GmailError('CLEO_PROSPECT_NOT_FOUND',404);
  return prospect;
}

async function lockQuoteProspect(db:Prisma.TransactionClient,actor:CrewActor,id:string) {
  await db.$queryRaw`SELECT id FROM "Prospect" WHERE id=${id} AND "ownerEmail"=${actor.email} FOR UPDATE`;
  const prospect=await quoteProspect(actor,id,db);
  if(prospect.archivedAt)throw new GmailError('CLEO_PROSPECT_ARCHIVED',409);
  return prospect;
}

export async function quoteWorkspace(actor:CrewActor,prospectId:string) {
  const prospect=await quoteProspect(actor,prospectId);
  const db=getDb();
  const [portals,attempts]=await Promise.all([
    db.crewAccount.findMany({
      where:{userId:actor.id,agent:quoteIntake,portalLine:prospect.line,portalUrl:{not:null}},
      select:{id:true,label:true,portalUrl:true,insurer:{select:{name:true}}},orderBy:{label:'asc'},
    }),
    db.cleoQuoteAttempt.findMany({where:{prospectId},select:attemptSelect,take:60,orderBy:[{createdAt:'desc'},{id:'desc'}]}),
  ]);
  return {
    prospect:{...prospect, gmailSource:undefined,fromGmail:Boolean(prospect.gmailSource),ownGmail:prospect.gmailSource?.userId===actor.id},
    portals:portals.flatMap(portal=>{
      const url=portalAddress.safeParse(portal.portalUrl);
      return url.success?[{id:portal.id,label:portal.label,host:new URL(url.data).hostname,insurer:portal.insurer.name}]:[];
    }),
    attempts:attempts.map(({userId,...attempt})=>({...attempt,own:userId===actor.id})),
  };
}

export async function startPortalQuote(actor:CrewActor,prospectId:string,accountId:string,requestId:string){
  return getDb().$transaction(async tx=>{
    const prospect=await lockQuoteProspect(tx,actor,prospectId);
    const account=await tx.crewAccount.findFirst({
      where:{id:accountId,userId:actor.id,agent:quoteIntake,portalLine:prospect.line,portalUrl:{not:null}},
      select:{id:true,label:true,portalUrl:true,sealed:true,insurer:{select:{name:true}}},
    });
    const url=portalAddress.safeParse(account?.portalUrl);
    if(!account||!url.success)throw new GmailError('CLEO_PORTAL_UNAVAILABLE',404);
    const result=await tx.cleoQuoteAttempt.createMany({
      data:{id:requestId,prospectId,userId:actor.id,accountId:account.id,insurerName:account.insurer.name,
        portalLabel:account.label,portalHost:new URL(url.data).hostname,hadCredentials:Boolean(account.sealed)},
      skipDuplicates:true,
    });
    if(!result.count&&!await tx.cleoQuoteAttempt.findFirst({
      where:{id:requestId,prospectId,userId:actor.id,accountId},select:{id:true},
    }))throw new GmailError('CLEO_ATTEMPT_CHANGED',409);
    return {attemptId:requestId};
  });
}

export async function currentPortalQuote(actor:CrewActor,prospectId:string,attemptId:string){
  const prospect=await quoteProspect(actor,prospectId);
  if(prospect.archivedAt)throw new GmailError('CLEO_PROSPECT_ARCHIVED',409);
  const attempt=await getDb().cleoQuoteAttempt.findFirst({
    where:{id:attemptId,prospectId,userId:actor.id},
    select:{accountId:true,portalHost:true},
  });
  if(!attempt)throw new GmailError('CLEO_ATTEMPT_NOT_FOUND',404);
  const account=await getDb().crewAccount.findFirst({
    where:{id:attempt.accountId,userId:actor.id,agent:quoteIntake,portalLine:prospect.line},select:{portalUrl:true},
  });
  const address=portalAddress.safeParse(account?.portalUrl);
  if(!address.success||new URL(address.data).hostname!==attempt.portalHost)
    throw new GmailError('CLEO_PORTAL_UNAVAILABLE',404);
  return address.data;
}

export async function attachPortalQuote(actor:CrewActor,prospectId:string,attemptId:string,file:File) {
  const prospect=await quoteProspect(actor,prospectId);
  if(prospect.archivedAt)throw new GmailError('CLEO_PROSPECT_ARCHIVED',409);
  if(file.type&&file.type!=='application/pdf')throw new FileError('FILE_TYPE_INVALID',415);
  const bytes=new Uint8Array(await file.arrayBuffer());
  const checked=validateFile(file.name,'application/pdf',bytes);
  const digest=createHash('sha256').update(bytes).digest('hex');
  const db=getDb();
  const attempt=await db.cleoQuoteAttempt.findFirst({
    where:{id:attemptId,prospectId,userId:actor.id},select:{id:true},
  });
  if(!attempt)throw new GmailError('CLEO_ATTEMPT_NOT_FOUND',404);
  const where={attemptId_digest:{attemptId,digest}};
  const select={id:true,name:true,createdAt:true} as const;
  const previous=await db.cleoQuoteFile.findUnique({where,select});
  if(previous)return previous;
  const storage=getR2();
  const id=randomUUID(), storageKey='aj/quote-artifacts/'+id+'.pdf';
  let keep=false;
  try{
    await storage.put(storageKey,bytes,'application/pdf');
    const saved=await db.$transaction(async tx=>{
      await lockQuoteProspect(tx,actor,prospectId);
      const locked=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "CleoQuoteAttempt" WHERE id=${attemptId}::uuid FOR UPDATE`;
      if(!locked.length)throw new GmailError('CLEO_ATTEMPT_NOT_FOUND',404);
      const existing=await tx.cleoQuoteFile.findUnique({where,select});
      if(existing)return existing;
      if(await tx.cleoQuoteFile.count({where:{attemptId}})>=quoteFileLimit)throw new GmailError('CLEO_FILE_LIMIT',422);
      return tx.cleoQuoteFile.create({data:{id,attemptId,name:checked.name,digest,storageKey},select});
    });
    keep=saved.id===id;
    return saved;
  }catch(error){
    // A lost database response can arrive after commit. Check ownership of this object before removing it.
    try{keep=Boolean(await db.cleoQuoteFile.findUnique({where:{id},select:{id:true}}));}
    catch{keep=true;}
    throw error;
  }finally{
    if(!keep)await storage.remove(storageKey).catch(()=>console.error('CLEO_QUOTE_FILE_CLEANUP_REQUIRED'));
  }
}

export async function quoteFileLink(actor:CrewActor,prospectId:string,fileId:string) {
  const result=await getDb().cleoQuoteFile.findFirst({
    where:{id:fileId,attempt:{prospectId,prospect:scopedWhere('prospectos',{ownerEmail:actor.email},actor)}},
    select:{name:true,storageKey:true},
  });
  if(!result||!/^aj\/quote-artifacts\/[a-f0-9-]{36}\.pdf$/.test(result.storageKey))
    throw new GmailError('CLEO_FILE_NOT_FOUND',404);
  return getR2().downloadUrl(result.storageKey,result.name);
}
