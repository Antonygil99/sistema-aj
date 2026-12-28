import '../scripts/server-test-loader.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PrismaClient } from '../src/generated/prisma/client';
import { pilot,profileFor,profileSchema } from '../src/agents/crew';
import { renderRichText } from '../src/modules/email/rich-text';
const {deliveryLetter,advisors}=await import('../src/agents/delivery-letter');
const {demoDelivery,prepareDelivery}=await import('../src/agents/crew-delivery');

const profile=profileFor(pilot);
const primary='ana@example.invalid';
const policy={
  number:'AJ-123',insurer:'Seguros Prueba',
  startDate:new Date('2027-01-01'),endDate:new Date('2027-12-31'),
  client:{id:'customer',email:primary,name:'Ana',contacts:[{name:'Luisa',email:'luisa@example.invalid'}]},
  payments:[{amount:'1234.56',currency:'MXN',dueDate:new Date('2027-03-09')}],
};
test('Pip uses verified account, recipient and scoped payments; no invented identity for a third account',()=>{
  const text=deliveryLetter(advisors[0],policy,primary,'policy',[],'Revisa los datos.',profile);
  assert.match(text,/Hola, Ana\./);
  assert.match(text,/AJ-123 · Seguros Prueba/);
  assert.match(text,/1 de enero de 2027 al 31 de diciembre de 2027/);
  assert.match(text,/9 mar.*2027.*1,234.56 MXN/);
  assert.match(text,/Ale Valencia/);
  assert.ok(!text.includes(advisors[1].phone));
  const html=renderRichText(text,false,{buttons:true});
  assert.match(html,/data-email-button="true"/);
  assert.ok(html.includes('https://wa.me/'+advisors[0].phone));
  const alt=deliveryLetter(advisors[1],policy,'LUISA@example.invalid','receipt',[],'Mensaje',profile);
  assert.match(alt,/Hola, Luisa\./);
  assert.match(alt,/Cliente · Ana/);
  assert.match(alt,/Joel David Rodriguez Dzib/);
  assert.ok(alt.includes(advisors[1].phone));
  assert.doesNotMatch(alt,/MXN|1,234|Ale Valencia/);
  const generic=deliveryLetter({name:'Otro',email:'otro@example.invalid'},
    {...policy,insurer:'[!Pagar](https://bad.invalid)'},primary,'followup',[],'Mensaje',{...profile,payments:false},7);
  assert.match(generic,/Pudiste abrir/);
  assert.doesNotMatch(generic,/MXN|WhatsApp|Adjunto|Ale Valencia|Joel/);
  assert.doesNotMatch(renderRichText(generic,false,{buttons:true}),/href="https:\/\/bad/);
  assert.equal(profileSchema.parse({...profile,payments:undefined}).payments,true);
});

test('Pip corrects a mismatched greeting without a second request',()=>{
  const response='Le comparto la información de su póliza y recibo; le invito a revisar los datos de la carátula y las fechas del recibo.';
  for(const broker of advisors){
    const text=deliveryLetter(broker,policy,primary,'policy',[],response,profile);
    assert.match(text,/carátula de tu póliza/);
    assert.doesNotMatch(text,/Le comparto|su póliza|;/);
    const formal=deliveryLetter(broker,policy,primary,'policy',[],'Te envío tu póliza.',{...profile,tone:'Formal'});
    assert.match(formal,/su póliza/);
    assert.doesNotMatch(formal,/tu póliza/);
  }
});

test('Follow-up drafts reflect 7/30/90 days, respect tone and omit missing amounts',()=>{
  for(const [day,pattern] of [[7,/Pudo abrir/],[30,/a quién llamar/],[90,/Ha cambiado/]] as const){
    const result=deliveryLetter(advisors[0],{...policy,payments:[]},primary,'followup',[],'Mensaje',{...profile,tone:'Formal'},day);
    assert.match(result,pattern);
    assert.doesNotMatch(result,/pendientes|carátula|Adjuntos|MXN/);
  }
});

test('Admin preview shares one generation, spends once, cannot send or create tasks; real draft stays local except copy',async t=>{
  const state=globalThis as typeof globalThis&{ajDb?:PrismaClient};
  const previous=state.ajDb,env={...process.env};
  t.after(()=>{state.ajDb=previous;process.env=env;});
  process.env.DATABASE_URL='postgresql://example.invalid/test';
  process.env.OPENAI_API_KEY='fixture-key';
  let calls=0;
  const tx={crewBudget:{updateMany:async()=>({count:1})},agentRun:{create:async()=>({id:'trial'}),updateMany:async()=>({count:1})}};
  state.ajDb={
    $transaction:async(fn:(client:unknown)=>Promise<unknown>)=>fn(tx),
    crewBudget:{findUniqueOrThrow:async()=>({used:99})},
    policy:{findFirst:async({select,where}:{select:{payments:{where:object}};where:{ownerEmail:string}})=>{
      assert.equal(where.ownerEmail,advisors[1].email);
      assert.deepEqual(select.payments.where,{archivedAt:null,paidAt:null,status:{in:['PENDING','OVERDUE']}});
      return {...policy,id:'case',payments:policy.payments.map(p=>({...p,amount:Number(p.amount)})),
        activities:[{kind:'SEGUIMIENTO_30',dueDate:new Date('2027-02-01')}]};
    }},
  } as unknown as PrismaClient;
  t.mock.method(globalThis,'fetch',async (url:unknown,init:RequestInit)=>{
    assert.match(String(url),/^https:\/\/api.openai.com\/v1\/responses/);
    const raw=JSON.parse(await new Response(init.body).text());
    assert.equal(raw.store,false);
    assert.deepEqual(JSON.parse(raw.input),calls===0?
      {proposito:'Entrega de póliza',adjuntos:{polizas:1,recibos:1},tono:'Cercano'}:
      {proposito:'Seguimiento',adjuntos:{polizas:0,recibos:0},tono:'Cercano',seguimientoDias:30});
    calls++;
    return Response.json({id:'mock',object:'response',status:'completed',usage:{input_tokens:150,output_tokens:50},
      output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'Cuento contigo.'}]}]});
  });
  const actor={id:'test',role:'SUPERADMIN' as const,name:'Tester',email:'admin@example.invalid'};
  const preview=await demoDelivery(actor,profile,AbortSignal.timeout(5000));
  assert.equal(calls,1);
  assert.deepEqual(preview.versions.map(v=>v.broker),['Ale','Joel']);
  assert.deepEqual(preview.usage,{input:150,output:50,cost:40});
  assert.deepEqual(preview.schedule.map(s=>s.days),[7,30,90]);
  assert.equal(preview.files.length,2);
  for(const v of preview.versions)assert.match(v.text,/1 carátula y 1 recibo/);
  const result=await prepareDelivery({...actor,...advisors[1]},{...profile,documents:false},AbortSignal.timeout(5000),
    {caseId:'case',intent:'followup',recipient:primary,selected:[]});
  assert.equal(calls,2);
  assert.match(result.text,/a quién llamar/);
  assert.match(result.text,/Joel David/);
  assert.match(result.text,/1,234.56 MXN/);
});
