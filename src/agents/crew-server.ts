import 'server-only';
import { createCipheriv, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getDb } from '@/lib/db';
import type { Actor } from '@/lib/api';
import { GmailError } from '@/modules/gmail/google';
import { hasGmailSend, owner } from '@/modules/gmail/server';
import { crewIds, pilot, profileFor, profileSchema, quoteIntake, type CrewState } from './crew';
import { budgetId } from './pilot-budget';
import { quotePortalAccount } from './quote-portals';

export type CrewActor=Actor & {id:string;email:string};
export function pilotAllowed(user:Pick<Actor,'email'|'role'>) {
  return !!user.email && (user.role==='SUPERADMIN' || (user.role==='ADMIN' &&
    process.env.AJ_CREW_EMAILS?.toLowerCase().split(',').map(s=>s.trim()).includes(user.email.toLowerCase())===true));
}
export async function crewOwner(request:Request) {
  const actor=await owner(request);
  if(actor.denied) return actor.denied;
  if(!pilotAllowed(actor)) throw new GmailError('CREW_FORBIDDEN',403);
  return actor;
}

const vaultKey=()=>{
  const value=process.env.AJ_CREW_VAULT_KEY?.trim();
  return value && /^[0-9a-f]{64}$/i.test(value) ? Buffer.from(value,'hex') : null;
};
export function sealAccount(meta:{id:string;userId:string;agent:string;insurerId:string},login:string,password:string){
  const key=vaultKey();
  if(!key)throw new GmailError('CREW_VAULT_OFFLINE',503);
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(Buffer.from(JSON.stringify(['aj-crew-v1',meta.id,meta.userId,meta.agent,meta.insurerId])));
  const encrypted=Buffer.concat([cipher.update(JSON.stringify({login,password}),'utf8'),cipher.final()]);
  return 'v1.'+[iv,encrypted,cipher.getAuthTag()].map(b=>b.toString('base64url')).join('.');
}

export const configSchema=z.discriminatedUnion('action',[
  quotePortalAccount,
  z.strictObject({action:z.literal('save'),agent:z.enum(crewIds),settings:profileSchema}),
  z.strictObject({action:z.literal('account'),agent:z.enum(crewIds),label:z.string().trim().min(1).max(48),
    insurerId:z.string().min(1).max(100),login:z.string().trim().min(1).max(220),password:z.string().min(1).max(512)}),
  z.strictObject({action:z.literal('forget'),agent:z.enum(crewIds),id:z.uuid()}),
]);
export async function requireCleo(userId:string) {
  const saved=await getDb().crewProfile.findUnique({where:{userId_agent:{userId,agent:quoteIntake}},select:{settings:true}});
  if (!profileFor(quoteIntake,saved?.settings).added) throw new GmailError('CREW_FORBIDDEN',403);
}

export async function configureCrew(userId:string,input:z.infer<typeof configSchema>){
  const db=getDb();
  const key={userId,agent:input.agent};
  if(input.action==='save'){
    await db.crewProfile.upsert({where:{userId_agent:key},create:{...key,settings:input.settings},update:{settings:input.settings}});
  }else if(input.action==='forget'){
    await db.crewAccount.deleteMany({where:{...key,id:input.id}});
  }else if(input.action==='quotePortal'){
    await requireCleo(userId);
    const existing=input.id?await db.crewAccount.findFirst({where:{...key,id:input.id},select:{id:true,portalUrl:true,insurerId:true,sealed:true}}):null;
    if(input.id&&!existing)throw new GmailError('CREW_INVALID',404);
    if(!await db.insurer.findUnique({where:{id:input.insurerId},select:{id:true}}))throw new GmailError('CREW_INVALID',400);
    const meta={...key,id:existing?.id??randomUUID(),insurerId:input.insurerId};
    let sealed:string|null=null;
    if(input.mode==='credentials'){
      if(input.login&&input.password)sealed=sealAccount(meta,input.login,input.password);
      else if(existing?.sealed&&existing.portalUrl===input.portalUrl&&existing.insurerId===input.insurerId)sealed=existing.sealed;
      else throw new GmailError('CREW_PORTAL_CREDENTIALS',422);
    }
    const data={label:input.label,insurerId:input.insurerId,portalUrl:input.portalUrl,portalLine:input.portalLine,sealed};
    if(existing){
      const updated=await db.crewAccount.updateMany({where:{...key,id:existing.id,insurerId:existing.insurerId,portalUrl:existing.portalUrl,sealed:existing.sealed},data});
      if(!updated.count)throw new GmailError('CREW_PORTAL_CHANGED',409);
    }else await db.crewAccount.create({data:{...meta,...data},select:{id:true}});
  }else{
    if(!await db.insurer.findUnique({where:{id:input.insurerId},select:{id:true}})) throw new GmailError('CREW_INVALID',400);
    const meta={...key,id:randomUUID(),insurerId:input.insurerId};
    await db.crewAccount.create({data:{...meta,label:input.label,sealed:sealAccount(meta,input.login,input.password)},select:{id:true}});
  }
}
export async function crewState(userId:string):Promise<CrewState>{
  const db=getDb();
  const [rows,accounts,insurers,budget,link]=await Promise.all([
    db.crewProfile.findMany({where:{userId},select:{agent:true,settings:true}}),
    db.crewAccount.findMany({where:{userId},select:{id:true,agent:true,label:true,insurerId:true,portalUrl:true,portalLine:true,sealed:true},orderBy:{label:'asc'}}),
    db.insurer.findMany({select:{id:true,name:true},orderBy:{name:'asc'}}),
    db.crewBudget.findUnique({where:{id:budgetId}}),
    db.gmailConnection.findUnique({where:{userId},select:{accountId:true}}),
  ]);
  const account=link?.accountId ? await db.authAccount.findFirst({where:{id:link.accountId,userId,providerId:'google'},select:{scope:true}}):null;
  return {profiles:Object.fromEntries(crewIds.map(id=>[id,profileFor(id,rows.find(r=>r.agent===id)?.settings)])) as CrewState['profiles'],
    accounts:accounts.map(({sealed,portalUrl,portalLine,...info})=>({...info,portalUrl:portalUrl??undefined,portalLine:portalLine??undefined,hasCredentials:Boolean(sealed)})),
    insurers,budget:budget?.used??1000000,vault:Boolean(vaultKey()),ready:Boolean(process.env.OPENAI_API_KEY?.trim()&&budget),
    gmail:account ? (hasGmailSend(account.scope)?'connected':'authorize'):'disconnected'};
}
export async function deliveryAccess(userId:string){
  const saved=await getDb().crewProfile.findUnique({where:{userId_agent:{userId,agent:pilot}}});
  if(saved && !profileSchema.safeParse(saved.settings).success) throw new GmailError('CREW_FORBIDDEN',403);
  const profile=profileFor(pilot,saved?.settings);
  if(!profile.added)throw new GmailError('CREW_FORBIDDEN',403);
  return profile;
}
