import '../scripts/server-test-loader.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv, randomBytes } from 'node:crypto';
import type { PrismaClient } from '../src/generated/prisma/client';
import { planQuery, pilot, profileFor, type CaseDetails, reserveMicro, limitMicro } from '../src/agents/crew';
const {pilotAllowed, sealAccount}=await import('../src/agents/crew-server');
const {ownActive, selectedFiles, checkRecipient}=await import('../src/agents/crew-delivery');
const {actualMicro,reserveDraft,settleDraft}=await import('../src/agents/pilot-budget');
import { replyMime,replyRequest } from '../src/modules/gmail/reply';

test('pilot access requires an actual broker on the list or the administrator',t=>{
  const before={...process.env};
  t.after(()=>{process.env=before;});
  process.env.AJ_CREW_EMAILS='one@example.org, two@example.org';
  assert.ok(pilotAllowed({role:'ADMIN',email:'ONE@example.org'}));
  assert.ok(pilotAllowed({role:'ADMIN',email:'two@example.org'}));
  assert.ok(!pilotAllowed({role:'ADMIN',email:'third@example.org'}));
  assert.ok(!pilotAllowed({role:'USER',email:'one@example.org'}));
  assert.ok(!pilotAllowed({role:'ADMIN',email:null}));
  const where=ownActive({id:'one',role:'ADMIN',name:'Broker',email:'one@example.org'});
  assert.equal(where.ownerEmail,'one@example.org');
  assert.equal(where.status,'ACTIVE');
  assert.equal(where.archivedAt,null);
});

test('delivery filters and search stay local',()=>{
  assert.deepEqual(planQuery('¿Qué pólizas me faltan por entregar?'),{kind:'pending',query:''});
  assert.deepEqual(planQuery('Seguimientos atrasados'),{kind:'overdue',query:''});
  assert.deepEqual(planQuery('Busca la póliza AX-019/5'),{kind:'search',query:'ax 019 5'});
  assert.deepEqual(planQuery('Busca a Sofía López'),{kind:'search',query:'sofia lopez'});
});

test('a reviewed document can only be attached to its own delivery and recipient',()=>{
  const p=profileFor(pilot);
  const doc={id:'A',policyId:'P1',name:'A.pdf',policyNumber:'10',clientName:'A',clientId:'A',kind:'POLICY_COVER' as const};
  const info:CaseDetails={id:'P1',clientId:'A',client:'A',number:'10',insurer:'I',delivered:false,
    recipients:['one@example.org'],documents:[doc,{...doc,id:'B',policyId:'P2'}]};
  assert.throws(()=>checkRecipient(info,'other@example.org'),{code:'CREW_RECIPIENT'});
  assert.throws(()=>selectedFiles(info,p,'policy',['B']),{code:'CREW_DOCUMENTS'});
  assert.throws(()=>selectedFiles(info,p,'policy',[]),{code:'CREW_DOCUMENTS'});
  assert.throws(()=>selectedFiles(info,p,'receipt',['A']),{code:'CREW_DOCUMENTS'});
  assert.throws(()=>selectedFiles(info,{...p,documents:false},'policy',['A']),{code:'CREW_FORBIDDEN'});
  assert.throws(()=>selectedFiles(info,{...p,followups:false},'followup',[]),{code:'CREW_FORBIDDEN'});
  assert.deepEqual(selectedFiles(info,p,'policy',['A']),[doc]);
});

test('new Gmail delivery requires explicit review and omits reply-only headers',()=>{
  const data={id:'new',text:'Mensaje',requestId:'a4f64b24-e31a-45e1-bf39-9e37199bd284',
    delivery:{caseId:'P1',recipient:'one@example.org',intent:'followup',newMessage:true}};
  assert.equal(replyRequest.safeParse(data).success,false);
  assert.ok(replyRequest.safeParse({...data,delivery:{...data.delivery,confirmed:true}}).success);
  const message=Buffer.from(replyMime('broker@example.org',{to:data.delivery.recipient,subject:'Entrega'},data.text),'base64url').toString();
  assert.match(message,/To: one@example.org/);
  assert.doesNotMatch(message,/In-Reply-To:|References:/);
  assert.throws(()=>replyMime('broker@example.org',{to:'one@example.org',subject:'Entrega\r\nCc: test@example.org'},'msg'));
});

test('insurer credentials are bound to one owner, agent and account and fail closed without key',t=>{
  const before={...process.env};t.after(()=>{process.env=before;});
  const meta={id:'account1',userId:'one',agent:pilot,insurerId:'ii'};
  delete process.env.AJ_CREW_VAULT_KEY;
  assert.throws(()=>sealAccount(meta,'test-user','test-password'),{code:'CREW_VAULT_OFFLINE'});
  const key=randomBytes(32);process.env.AJ_CREW_VAULT_KEY=key.toString('hex');
  const sealed=sealAccount(meta,'test-user','test-password');
  assert.doesNotMatch(sealed,/test-password|test-user/);
  assert.notEqual(sealed,sealAccount(meta,'test-user','test-password'));
  const [iv,cipher,tag]=sealed.split('.').slice(1).map(v=>Buffer.from(v,'base64url'));
  function read(user:string){
    const decipher=createDecipheriv('aes-256-gcm',key,iv);
    decipher.setAuthTag(tag);decipher.setAAD(Buffer.from(JSON.stringify(['aj-crew-v1',meta.id,user,pilot,'ii'])));
    return Buffer.concat([decipher.update(cipher),decipher.final()]).toString();
  }
  assert.throws(()=>read('two'));
  assert.equal(JSON.parse(read('one')).login,'test-user');
});

test('concurrent reservations share the last slot, settlement is idempotent, ambiguous calls retain the maximum',async t=>{
  const state=globalThis as typeof globalThis&{ajDb?:PrismaClient};
  const old=state.ajDb,env={...process.env};t.after(()=>{state.ajDb=old;process.env=env;});
  process.env.DATABASE_URL='postgresql://example.invalid/test';
  let used=limitMicro-reserveMicro,settled=false;
  const tx={
    crewBudget:{updateMany:async({where,data}:{where:{used:{lte:number}};data:{used:{increment?:number;decrement?:number}}})=>{
      if(data.used.increment&&used>where.used.lte)return {count:0};
      used+=data.used.increment??-(data.used.decrement??0);return {count:1};
    }},
    agentRun:{create:async()=>({id:'run'}),updateMany:async()=>{if(settled)return {count:0};settled=true;return {count:1};}},
  };
  state.ajDb={$transaction:async(fn:(t:typeof tx)=>Promise<unknown>)=>fn(tx)} as unknown as PrismaClient;
  const orders=await Promise.allSettled(['one','two'].map(userId=>reserveDraft({userId,purpose:'policy'})));
  assert.equal(orders.filter(result=>result.status==='fulfilled').length,1);
  assert.equal(used,limitMicro);
  assert.equal(actualMicro(),reserveMicro);
  const usage={input_tokens:201,output_tokens:30};
  assert.equal(actualMicro(usage),36);
  await settleDraft('run','DONE',usage);
  await settleDraft('run','DONE',usage);
  assert.equal(used,limitMicro-reserveMicro+36);
  await assert.rejects(reserveDraft({userId:'two',purpose:'followup'}),{code:'CREW_LIMIT'});
});
