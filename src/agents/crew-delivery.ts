import 'server-only';
import { z } from 'zod';
import { getDb } from '@/lib/db';
import { getAreaDb } from '@/modules/areas/db';
import { smartSearchWhere } from '@/modules/smart-search-server';
import { followUps, followUpSchedule } from '@/modules/polizas/delivery';
import { advisors, deliveryLetter, paymentLimit, taskFor, type LetterDetails } from './delivery-letter';
import { formatDay, storedDay } from '@/modules/email/notices';
import { deliverableWhere } from '@/modules/documentos/delivery';
import { isManagedKey } from '@/modules/documentos/file-policy';
import { GmailError } from '@/modules/gmail/google';
import { grant } from '@/modules/gmail/server';
import { draftWithOpenAI } from '@/modules/gmail/reply-draft';
import type { DraftIntent, ReplyDocument } from '@/modules/gmail/reply-options';
import type { CaseRow, CaseDetails, Profile, QueueKind, QueuePage, DemoResult } from './crew';
import type { CrewActor } from './crew-server';
import { actualMicro, budgetId } from './pilot-budget';

function requireAccess(enabled:boolean){
  if(!enabled)throw new GmailError('CREW_FORBIDDEN',403);
}
export function ownActive(actor:CrewActor){
  return {ownerEmail:actor.email,archivedAt:null,status:'ACTIVE' as const,client:{archivedAt:null}};
}
function pending(actor:CrewActor){
  return {archivedAt:null,kind:{in:followUps.map(step=>step.kind)},status:'PENDING' as const,
    OR:[{ownerEmail:actor.email},{ownerEmail:null}],dueDate:{not:null}};
}
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City'}).format(new Date());
function fields(actor:CrewActor,profile:Profile){
  return {id:true,number:true,insurer:true,deliveredAt:true,client:{select:{id:true,name:true}},
    activities:profile.followups?{where:pending(actor),orderBy:{dueDate:'asc' as const},take:1,select:{kind:true,dueDate:true}}:false} as const;
}
function asRow(policy:{id:string;number:string;insurer:string;deliveredAt:Date|null;client:{name:string;id:string};
  activities?:{kind:string|null;dueDate:Date|null}[]}):CaseRow{
  const activity=policy.activities?.[0];
  const step=followUps.find(item=>item.kind===activity?.kind);
  const date=activity?.dueDate?.toISOString().slice(0,10);
  return {id:policy.id,number:policy.number,client:policy.client.name,clientId:policy.client.id,insurer:policy.insurer,
    delivered:Boolean(policy.deliveredAt),next:step&&date?{days:step.days,date,overdue:date<today()}:undefined};
}
export async function queue(actor:CrewActor,profile:Profile,kind:QueueKind,query:string,offset:number):Promise<QueuePage>{
  requireAccess(profile.policies);
  const db=getAreaDb(actor);
  const follow=kind==='followup'||kind==='overdue';
  if(follow)requireAccess(profile.followups);
  const search=await smartSearchWhere('polizas',query,db);
  const filter=follow ? {activities:{some:{...pending(actor),...(kind==='overdue'?{dueDate:{lt:new Date(today())}}:{})}}}
    :kind==='pending'?{deliveredAt:null}:{};
  const rows=await db.policy.findMany({where:{...ownActive(actor),...search,...filter},select:fields(actor,profile),
    orderBy:[{startDate:'desc'},{id:'asc'}],skip:offset,take:6});
  await getDb().agentRun.create({data:{agent:budgetId,status:'DONE',input:{userId:actor.id,purpose:kind},output:{count:Math.min(rows.length,5),chargedMicro:0}}});
  return {kind,query,offset,more:rows.length>5,rows:rows.slice(0,5).map(asRow)};
}

export async function caseDetails(actor:CrewActor,profile:Profile,caseId:string):Promise<CaseDetails>{
  return (await loadCase(actor,profile,caseId,false)).info;
}
async function loadCase(actor:CrewActor,profile:Profile,caseId:string,forDraft:boolean){
  requireAccess(profile.policies);
  const db=getAreaDb(actor);
  const policy=await db.policy.findFirst({where:{...ownActive(actor),id:caseId},select:{...fields(actor,profile),
    startDate:true,endDate:true,
    payments:forDraft&&profile.payments?{where:{archivedAt:null,paidAt:null,status:{in:['PENDING','OVERDUE']}},
      orderBy:[{dueDate:'asc'},{id:'asc'}],take:paymentLimit+1,select:{dueDate:true,amount:true,currency:true}}:false,
    client:{select:{id:true,name:true,email:true,contacts:{select:{email:true,name:true}}}}}});
  if(!policy)throw new GmailError('CREW_CASE',404);
  const row=asRow(policy);
  const recipients=[...new Set([policy.client.email,...policy.client.contacts.map(c=>c.email)]
    .flatMap(value=>value && z.email().max(254).safeParse(value.trim()).success?[value.trim().toLowerCase()]:[]))];
  const files=profile.documents?await db.document.findMany({
    where:{...deliverableWhere(row.clientId),policyId:caseId,policy:{...ownActive(actor),clientId:row.clientId}},
    select:{id:true,name:true,deliveryKind:true,storageKey:true},orderBy:{updatedAt:'desc'},take:50}):[];
  const documents=files.flatMap<ReplyDocument>(doc=>isManagedKey(doc.storageKey)&&
    (doc.deliveryKind==='POLICY_COVER'||doc.deliveryKind==='PAYMENT_RECEIPT')?
      [{id:doc.id,name:doc.name,kind:doc.deliveryKind,clientId:row.clientId,clientName:row.client,policyId:row.id,policyNumber:row.number}]:[]);
  const letter:LetterDetails={client:policy.client,number:policy.number,insurer:policy.insurer,
    startDate:policy.startDate,endDate:policy.endDate,
    payments:(policy.payments??[]).map(p=>({...p,amount:p.amount.toFixed(2)}))};
  return {info:{...row,recipients,documents},letter};
}
export function checkRecipient(info:CaseDetails,recipient:string){
  if(!info.recipients.includes(recipient.toLowerCase()))throw new GmailError('CREW_RECIPIENT',422);
}
export function selectedFiles(info:CaseDetails,profile:Profile,intent:DraftIntent,ids:string[]){
  if(intent==='followup')requireAccess(profile.followups);
  if(ids.length)requireAccess(profile.documents);
  const files=info.documents.filter(doc=>ids.includes(doc.id)&&doc.policyId===info.id);
  if(files.length!==ids.length || (intent==='policy'&&!files.some(doc=>doc.kind==='POLICY_COVER')) ||
    (intent==='receipt'&&!files.some(doc=>doc.kind==='PAYMENT_RECEIPT')))throw new GmailError('CREW_DOCUMENTS',422);
  return files;
}
export function subjectFor(intent:DraftIntent){
  return {policy:'Entrega de tu póliza',followup:'Seguimiento de tu póliza',receipt:'Recibos de tu póliza'}[intent];
}
export async function prepareDelivery(actor:CrewActor,profile:Profile,signal:AbortSignal,
    input:{caseId:string;recipient:string;intent:DraftIntent;selected:string[]}){
  const {info,letter}=await loadCase(actor,profile,input.caseId,true);
  checkRecipient(info,input.recipient);
  const documents=selectedFiles(info,profile,input.intent,input.selected);
  const body=await draftWithOpenAI(input.intent,documents,signal,{userId:actor.id,purpose:'crew-'+input.intent},
    {tone:profile.tone,days:input.intent==='followup'?info.next?.days:undefined});
  const budget=await getDb().crewBudget.findUniqueOrThrow({where:{id:budgetId}});
  return {budget:budget.used,subject:subjectFor(input.intent),documents:info.documents,
    text:deliveryLetter(actor,letter,input.recipient,input.intent,documents,body,profile,info.next?.days)};
}

// One metered introduction, two local previews for the administrator. No mailbox,
// real policy, document IDs or delivery mutations are involved in this path.
export async function demoDelivery(actor:CrewActor,profile:Profile,signal:AbortSignal):Promise<DemoResult>{
  const start=new Date(today());
  const after=(days:number)=>new Date(start.getTime()+days*86400000);
  const recipient='ana@example.invalid';
  const example={client:{name:'Ana Ejemplo',email:recipient,contacts:[]},insurer:'Seguros Ejemplo',number:'DEMO-001',
    startDate:start,endDate:after(364),payments:[7,98,189,280].map(days=>({dueDate:after(days),amount:'1250.00',currency:'MXN'}))};
  const base={policyId:'demo',policyNumber:example.number,clientId:'demo',clientName:example.client.name};
  const docs:ReplyDocument[]=[
    {...base,id:'demo-cover',kind:'POLICY_COVER',name:'Carátula de ejemplo.pdf'},
    {...base,id:'demo-receipt',kind:'PAYMENT_RECEIPT',name:'Primer recibo de ejemplo.pdf'},
  ];
  let usage:DemoResult['usage'];
  const intro=await draftWithOpenAI('policy',docs,signal,{userId:actor.id,purpose:'demo'},{
    tone:profile.tone,onUsage:u=>{usage={input:u.input_tokens,output:u.output_tokens,cost:actualMicro(u)};},
  });
  const budget=await getDb().crewBudget.findUniqueOrThrow({where:{id:budgetId}});
  const brokers=actor.role==='SUPERADMIN'?advisors:[actor];
  return {budget:budget.used,usage,files:docs.map(d=>d.name),
    versions:brokers.map(broker=>({broker:'short' in broker?broker.short:broker.name,subject:'Entrega de prueba · '+example.number,
      text:deliveryLetter(broker,example,recipient,'policy',docs,intro,profile)})),
    schedule:profile.followups?followUpSchedule(start).map(s=>({days:s.days,date:formatDay(storedDay(s.dueDate)),task:taskFor(s.days)})):[]};
}
export async function searchThreads(actor:CrewActor,profile:Profile,request:Request,caseId:string,recipient:string){
  requireAccess(profile.gmail);
  const info=await caseDetails(actor,profile,caseId);
  checkRecipient(info,recipient);
  const link=await getDb().gmailConnection.findUnique({where:{userId:actor.id},select:{accountId:true}});
  if(!link?.accountId)throw new GmailError('GMAIL_DISCONNECTED');
  const {gmail,canSend}=await grant(request,actor.id,link.accountId);
  if(!canSend)throw new GmailError('GMAIL_SEND_PERMISSION',403);
  await gmail.verify(actor.email);
  const {messages}=await gmail.list('from:"'+recipient+'"',undefined,5);
  return {threads:messages.map(({id,subject,date})=>({id,subject,date}))};
}
