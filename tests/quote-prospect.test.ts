import '../scripts/server-test-loader.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { gmailScope } from '../src/modules/gmail/google';
import { assigneeFor } from '../src/modules/gmail/quote-prospect';
import type { PrismaClient } from '../src/generated/prisma/client';

test('Cleo creates one prospect per mailbox, thread and line with no mail writes',async t=>{
  const oldEnv={...process.env};
  const state=globalThis as typeof globalThis&{ajDb?:PrismaClient};
  const oldDb=state.ajDb;
  t.after(()=>{state.ajDb=oldDb;process.env=oldEnv;});
  const ale='ale@example.org',joel='joel@example.org';
  Object.assign(process.env,{
    DATABASE_URL:'postgresql://example.invalid/test',AJ_SUPERADMIN_EMAIL:'admin@example.org',
    BETTER_AUTH_URL:'https://example.org',
    BETTER_AUTH_SECRET:'tests-only-never-used-outside-this-process-12345',
    GOOGLE_CLIENT_ID:'test',GOOGLE_CLIENT_SECRET:'test',
    AJ_CREW_EMAILS:ale+','+joel,
  });
  const people=[
    {email:ale,role:'ADMIN',enabled:true,productLines:['MEDICAL','AUTO']},
    {email:joel,role:'ADMIN',enabled:true,productLines:['AUTO','MEDICAL']},
    {email:'else@example.org',role:'ADMIN',enabled:true,productLines:['MEDICAL']},
  ];
  const sources=new Map<string,{
    userId:string;messageId:string;conversationId:string;line:string;prospectId:string;prospect:{line:string};
  }>();
  let created=0,events=0,linked=true,cleoEnabled=true,googleRequests=0,archiveOrigin=false;
  const db={
    oauthResource:{findFirst:async()=>null,findMany:async()=>[],create:async()=>({})},
    accessGrant:{
      findUnique:async({where}:{where:{email:string}})=>people.find(person=>person.email===where.email),
      findMany:async()=>people,
    },
    authUser:{findMany:async({where}:{where:{email:{in:string[]}}})=>where.email.in.map(email=>({email,name:email.split('@')[0]}))},
    authAccount:{findFirst:async()=>({id:'ale-google',scope:gmailScope,refreshToken:'fake'})},
    gmailConnection:{findUnique:async()=>linked?{accountId:'ale-google'}:null},
    crewProfile:{findUnique:async()=>({settings:{name:'Cleo',added:cleoEnabled,shape:0,color:0,tone:'Cercano',documents:false,policies:false,payments:false,followups:false,gmail:true}})},
    prospectGmailSource:{
      findUnique:async({where}:{where:{prospectId?:string;userId?:string;userId_conversationId_line?:{userId:string;conversationId:string;line:string}}})=>{
        const key=where.userId_conversationId_line;
        if (key) return sources.get([key.userId,key.conversationId,key.line].join('/'));
        return [...sources.values()].find(row=>row.prospectId===where.prospectId&&row.userId===where.userId);
      },
    },
    prospect:{create:async({data}:{data:{
      ownerEmail:string;line:string;name:string;source:string;status:string;notes?:string;
      gmailSource:{create:{userId:string;messageId:string;conversationId:string;line:string}};
    }})=>{
      assert.equal(data.ownerEmail,data.line==='AUTO'?joel:ale);
      assert.equal(data.status,'INFORMACION_RECIBIDA');
      assert.equal(data.source,'Gmail · Cleo');
      assert.equal(data.notes,undefined);
      const source=data.gmailSource.create;
      const key=[source.userId,source.conversationId,source.line].join('/');
      if (sources.has(key)) throw Object.assign(new Error(),{code:'P2002'});
      const id='p'+(++created);
      sources.set(key,{...source,prospectId:id,prospect:{line:data.line}});
      return {id};
    }},
    crmEvent:{create:async({data}:{data:{label:string;details:unknown}})=>{
      assert.equal(data.label,'Prospecto desde Gmail');
      assert.ok(!JSON.stringify(data.details).includes('mail01'));
      events++;
    }},
    $transaction:async (work:(tx:unknown)=>unknown)=>work(db),
  };
  state.ajDb=db as unknown as PrismaClient;
  const {getAuth}=await import('../src/lib/auth');
  const auth=getAuth()!;
  t.mock.method(auth.api,'getSession',async()=>({user:{id:'one',name:'Ale',email:ale,emailVerified:true}}));
  t.mock.method(auth.api,'getAccessToken',async()=>({accessToken:'ale-token'}));
  t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
    const parsed=new URL(url);
    assert.equal(parsed.origin,'https://gmail.googleapis.com');
    assert.equal(init.method??'GET','GET');
    assert.equal(new Headers(init.headers).get('authorization'),'Bearer ale-token');
    assert.match(parsed.pathname,/^\/gmail\/v1\/users\/me\/messages\/mail0[1-4]$/);
    ++googleRequests;
    const id=parsed.pathname.split('/').at(-1);
    return id==='mail04' ? Response.json({}, {status:404}) : Response.json({
      id,threadId:'threadA',internalDate:'1700000000000',labelIds:id==='mail03'||archiveOrigin?[]:['INBOX'],
      snippet:'Contenido privado que no se debe copiar',payload:{headers:[]},
    });
  });
  const {GET,POST}=await import('../src/app/api/gmail/prospects/route');
  const {quoteOrigin}=await import('../src/modules/gmail/quote-prospect-server');
  const url='https://example.org/api/gmail/prospects';
  const send=(data:Record<string,unknown>={},user='one')=>POST(new Request(url,{
    method:'POST',headers:{'Content-Type':'application/json',Origin:'https://example.org','X-AJ-User':user},
    body:JSON.stringify({messageId:'mail01',line:'AUTO',ownerEmail:joel,name:'Cliente de prueba',...data}),
  }));
  const {people:assignees}=await (await GET(new Request(url))).json();
  assert.equal(assigneeFor('AUTO',assignees),joel);
  assert.equal(assigneeFor('MEDICAL',assignees),ale);
  assert.equal(assignees.length,2);

  assert.equal((await send({},'two')).status,403);
  cleoEnabled=false;
  assert.equal((await send()).status,403);
  assert.equal(googleRequests,0);
  cleoEnabled=true;
  assert.equal((await send({ownerEmail:'else@example.org'})).status,422);
  assert.equal((await send({messageId:'mail03'})).status,404);
  assert.equal((await send({messageId:'mail04'})).status,404);
  assert.equal(created,0);

  const [first,second]=await Promise.all([send(),send()]);
  assert.deepEqual([first.status,second.status].sort(),[200,201]);
  assert.equal((await first.json()).id,'p1');
  assert.equal((await second.json()).id,'p1');
  assert.deepEqual(await (await send({messageId:'mail02'})).json(),{created:false,id:'p1'});
  assert.equal((await send({line:'MEDICAL',ownerEmail:ale})).status,201);
  assert.equal(events,2);
  assert.equal(await quoteOrigin({id:'one',role:'ADMIN',email:ale,productLines:['AUTO']},'p1'),'mail01');
  assert.equal(await quoteOrigin({id:'two',role:'ADMIN',email:joel,productLines:['AUTO']},'p1'),undefined);
  assert.equal(await quoteOrigin({id:'one',role:'ADMIN',email:ale,productLines:['MEDICAL']},'p1'),undefined);
  const {POST:readInbox}=await import('../src/app/api/gmail/messages/route');
  const read=(body:Record<string,string>)=>readInbox(new Request('https://example.org/api/gmail/messages',{
    method:'POST',headers:{'Content-Type':'application/json',Origin:'https://example.org','X-AJ-User':'one'},body:JSON.stringify(body),
  }));
  archiveOrigin=true;
  assert.equal((await read({id:'mail01'})).status,404);
  assert.equal((await read({prospectOrigin:'p1'})).status,200);
  assert.equal((await read({prospectOrigin:'unknown'})).status,404);
  linked=false;
  assert.equal((await send()).status,409);
  assert.equal(created,2);
});
