import '../scripts/server-test-loader.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gmailClient,gmailScope,inboxRequest} from '../src/modules/gmail/google';
import {gmailSendScope, replyMime, replyRequest, replyTarget} from '../src/modules/gmail/reply';
import {renderRichText,inlineImageIds} from '../src/modules/email/rich-text';
import {sectionResults} from '../src/modules/search';
import type {PrismaClient} from '../src/generated/prisma/client';

const encode = (s:string) => Buffer.from(s).toString('base64url');
const base = {id:'feed01',internalDate:'1700000000000',labelIds:['INBOX','UNREAD']};

test('Gmail lists only inbox metadata with bounded pages and ignores messages archived in flight',async()=>{
  const requests:URL[]=[];
  const google = gmailClient('private',undefined,async(url,init)=>{
    const request = new URL(String(url));
    requests.push(request);
    assert.equal(request.origin,'https://gmail.googleapis.com');
    assert.match(request.pathname,/^\/gmail\/v1\/users\/me\/messages/);
    assert.equal(init?.method??'GET','GET');
    assert.equal(init?.cache,'no-store');
    assert.equal(new Headers(init?.headers).get('authorization'),'Bearer private');
    if (requests.length===1) return Response.json({messages:[{id:'feed01'},{id:'feed02'}],nextPageToken:'next'});
    assert.equal(request.searchParams.get('format'),'metadata');
    return Response.json(request.pathname.endsWith('02') ? {...base,labelIds:[]} : base);
  });
  const result = await google.list('from:cliente@example.org & label:all','page');
  const params = requests[0].searchParams;
  assert.equal(params.get('labelIds'),'INBOX');
  assert.equal(params.get('pageToken'),'page');
  assert.equal(params.get('maxResults'),'15');
  assert.equal(params.get('q'),'from:cliente@example.org & label:all');
  assert.equal(result.nextPageToken,'next');
  assert.equal(result.messages.length,1);
  assert.equal(result.messages[0].unread,true);
});

test('Gmail reader returns text only, skips attachment data and refuses archived mail',async()=>{
  const letter = (labelIds:string[])=>gmailClient('token',undefined,async()=>Response.json({...base,labelIds,
    payload:{mimeType:'multipart/mixed',parts:[
      {mimeType:'text/html',body:{data:encode('<head><style>bad</style></head><div>Hola &amp; adiós</div><script>bad</script><img src="https://invalid.test">')}},
      {mimeType:'text/plain',filename:'datos.txt',body:{data:encode('never read')}},
    ]}}));
  const opened = await letter(['INBOX']).open(base.id);
  assert.equal(opened.text,'Hola & adiós');
  assert.deepEqual(opened.attachments,['datos.txt']);
  await assert.rejects(letter(['SENT']).open(base.id),{code:'NOT_IN_INBOX'});
  await assert.rejects(letter([]).open('../other'));
});

test('Gmail extracts readable text from HTML delivered as text/plain',async()=>{
  const html = '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "https://example.test/tracking"><html><head><style>.hidden{display:none}</style></head><body><p>Hola &amp; adiós</p><p>Tu cotización está lista.</p><script>hidden()</script></body></html>';
  const subject = (text:string) => gmailClient('token',undefined,async()=>Response.json({...base,snippet:'Obt&eacute;n tu cotizaci&oacute;n',
    payload:{mimeType:'text/plain',body:{data:encode(text)}}}));
  for (const input of [html,html.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')]) {
    const opened = await subject(input).open(base.id);
    assert.equal(opened.text,'Hola & adiós\nTu cotización está lista.');
    assert.equal(opened.snippet,'Obtén tu cotización');
  }
  assert.equal((await subject('Si a < b, avísame.').open(base.id)).text,'Si a < b, avísame.');
});

test('Gmail compacts template padding without removing paragraph breaks',async()=>{
  const padding = ('\u200b\u034f\u00a0\u200c  \n').repeat(80);
  const htmlPadding = '<div>&nbsp;&#8203;<br>   <br><br></div>'.repeat(80);
  const open = (mimeType:string,text:string) => gmailClient('token',undefined,async()=>Response.json({
    ...base,snippet:'Oferta'+padding+'Disponible',payload:{mimeType,body:{data:encode(text)}},
  })).open(base.id);
  for (const letter of [
    await open('text/plain', 'Hola\r\n'+padding+'Tu renovación está lista.\n\nSaludos'),
    await open('text/html', '<p>Hola</p>'+htmlPadding+'<p>Tu renovación está lista.</p><br><p>Saludos</p>'),
  ]) {
    assert.equal(letter.text,'Hola\n\nTu renovación está lista.\n\nSaludos');
    assert.equal(letter.snippet,'Oferta Disponible');
  }
});

test('Gmail rejects other mailboxes, malformed identifiers and misconfigured Google projects',async()=>{
  assert.equal(inboxRequest.safeParse({q:'',userId:'someone-else'}).success,false);
  assert.equal(inboxRequest.safeParse({id:'../../profile'}).success,false);
  assert.equal(sectionResults('gmail','USER').length,0);
  assert.equal(sectionResults('gmail','ADMIN')[0]?.href,'/gmail');
  const google = gmailClient('token',undefined,async()=>Response.json({emailAddress:'one@example.org'}));
  await google.verify('ONE@example.org');
  await assert.rejects(google.verify('two@example.org'),{code:'GMAIL_MISMATCH'});
  const disabled = gmailClient('token',undefined,async()=>Response.json({error:{details:[{reason:'SERVICE_DISABLED'}]}},{status:403}));
  await assert.rejects(disabled.list(''),{code:'GMAIL_DISABLED'});
});

const replyHeaders = [
  {name:'From',value:'Cliente <cliente@example.org>'},
  {name:'Reply-To',value:'"Soporte, México" <respuestas@example.org>'},
  {name:'Message-ID',value:'<original@example.org>'},
  {name:'Subject',value:'Tu cotización'},
  {name:'References',value:'<prior@example.org>'},
];

test('Gmail uses the original thread and explicit Reply-To in a UTF-8 MIME reply',async()=>{
  let sent = false;
  const google = gmailClient('token',undefined,async(url,init)=>{
    if (!String(url).includes('/messages/send')) return Response.json({...base,threadId:'thread123',payload:{headers:replyHeaders}});
    sent = true;
    assert.equal(new Headers(init?.headers).get('Authorization'),'Bearer token');
    assert.equal(init?.method,'POST');
    const {threadId,raw} = JSON.parse(String(init?.body));
    assert.equal(threadId,'thread123');
    const [headers,body] = Buffer.from(raw,'base64url').toString().split('\r\n\r\n');
    assert.match(headers,/From: broker@example.org\r\nTo: respuestas@example.org\r\n/);
    assert.match(headers,/In-Reply-To: <original@example.org>/);
    assert.match(headers,/References: <prior@example.org>\r\n <original@example.org>/);
    assert.equal(Buffer.from(headers.match(/Subject: =\?UTF-8\?B\?([^?]+)/)![1],'base64').toString(),'Tu cotización');
    assert.equal(Buffer.from(body,'base64').toString(),'Hola, confirmo tu renovación.\r\nGracias');
    return Response.json({id:'sent123',threadId:'thread123'});
  });
  const target = await google.replyContext(base.id);
  const prepared = {threadId:target.threadId,raw:replyMime('broker@example.org',target,'Hola, confirmo tu renovación.\nGracias')};
  assert.equal(sent,false);
  assert.equal(await google.sendReply(prepared),'sent');
  assert.ok(sent);
});

test('Gmail sends HTML with a text alternative, inline images and downloadable files',()=>{
  const id = 'a4f64b24-e31a-45e1-bf39-9e37199bd284';
  const text = '**Hola**\n- Revisa el recibo\n[!Abrir detalles](https://example.org/recibos)\n![Carátula](cid:'+id+')';
  const target = replyTarget('thread123',replyHeaders)!;
  const html = renderRichText(text,false,{buttons:true,images:{[id]:'cid:'+id+'@sistema-aj'}});
  const raw = Buffer.from(replyMime('broker@example.org',target,{text,rich:true,files:[
    {name:'carátula.png',mimeType:'image/png',bytes:new Uint8Array([1,2]),inlineId:id},
    {name:'recibo.pdf',mimeType:'application/pdf',bytes:Buffer.from('%PDF-demo')},
  ]}),'base64url').toString();
  assert.ok(raw.includes('multipart/mixed'));
  assert.ok(raw.includes('multipart/alternative'));
  assert.ok(raw.includes('multipart/related'));
  assert.ok(raw.includes('Content-ID: <'+id+'@sistema-aj>'));
  assert.ok(raw.includes('Content-Disposition: attachment; filename="recibo.pdf"'));
  assert.match(html,/<strong>Hola<\/strong>.*<ul>/);
  assert.match(html,/data-email-button="true"/);
  assert.ok(!renderRichText('[!Abrir](javascript:alert)\n![Logo](https://example.org/pixel)',false,{buttons:true}).includes('<img'));
  assert.ok(!renderRichText('[!Abrir](javascript:alert)',false,{buttons:true}).includes('<a'));
  assert.deepEqual([...inlineImageIds(text)],[id]);
});

test('Gmail refuses headers that cannot be replied to safely in the same thread',()=>{
  const requestId = 'e1ac921b-698f-4a5a-98b4-a65257c1513b';
  assert.equal(replyRequest.safeParse({id:'a1',requestId,text:' hola ',from:'other@example.org'}).success,false);
  assert.equal(replyRequest.safeParse({id:'a1',requestId,text:'hola',to:'other@example.org'}).success,false);
  assert.equal(replyTarget('thread123',replyHeaders.filter(header=>header.name!=='Message-ID')),null);
  for (const value of ['a@example.org, b@example.org','a@example.org\r\nBcc: b@example.org','Bad <a@example.org>, Other <b@example.org>']) {
    assert.equal(replyTarget('thread123',replyHeaders.map(header=>header.name==='Reply-To'?{...header,value}:header)),null);
  }
  assert.equal(replyTarget('thread123',replyHeaders.filter(header=>header.name!=='Reply-To'))?.to,'cliente@example.org');
});

test('Gmail draft suggestions stay with one policy and OpenAI receives only purpose and attachment counts',async t=>{
  const {suggestedDocuments,draftWithOpenAI} = await import('../src/modules/gmail/reply-draft');
  const state = globalThis as typeof globalThis & {ajDb?:PrismaClient};
  const prev=state.ajDb;
  const savedEnv={...process.env};
  process.env.DATABASE_URL='postgresql://example.invalid/test';
  const tx={crewBudget:{updateMany:async()=>({count:1})},agentRun:{create:async()=>({id:'test'}),updateMany:async()=>({count:1})}};
  state.ajDb={$transaction:async(fn:(client:unknown)=>Promise<unknown>)=>fn(tx)} as unknown as PrismaClient;
  t.after(()=>{state.ajDb=prev;process.env=savedEnv;});
  const oldKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY='fixture-key';
  t.after(()=>{if(oldKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=oldKey;});
  const documents = [
    {id:'reviewed-123',name:'Poliza privada.pdf',policyId:'policy-1',policyNumber:'secret-number',kind:'POLICY_COVER' as const,clientId:'client1',clientName:'Nombre privado'},
  ];
  assert.deepEqual(suggestedDocuments('policy',documents,[]),documents);
  assert.deepEqual(suggestedDocuments('policy',[...documents,{...documents[0],id:'reviewed-456',policyId:'policy-2'}],[]),[]);
  assert.throws(()=>suggestedDocuments('policy',documents,['forbidden-doc']),{code:'GMAIL_DOCUMENT_NOT_ALLOWED'});
  t.mock.method(globalThis,'fetch',async(_url:unknown,init:RequestInit)=>{
    const encoded = await new Response(init.body).text();
    const raw = JSON.parse(encoded);
    assert.equal(raw.store,false);
    assert.deepEqual(JSON.parse(raw.input),{proposito:'Entrega de póliza',adjuntos:{polizas:1,recibos:0}});
    assert.ok(!encoded.includes('Nombre privado'));
    return Response.json({id:'response-mock',object:'response',status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'**Hola**. Adjunto la carátula.'}]}]});
  });
  assert.match(await draftWithOpenAI('policy',documents,new AbortController().signal,{userId:'broker',purpose:'gmail-policy'}),/carátula/);
});

test('Gmail routes bind authorizations, inbox and disconnect to the signed-in broker',async t=>{
  const env = {...process.env};
  Object.assign(process.env,{DATABASE_URL:'postgresql://example.invalid/test',BETTER_AUTH_URL:'https://example.org',
    BETTER_AUTH_SECRET:'only-a-test-secret-never-used-outside-this-mock-1234',GOOGLE_CLIENT_ID:'test',GOOGLE_CLIENT_SECRET:'test',
    AJ_SUPERADMIN_EMAIL:'admin@example.org',AJ_API_TOKEN:'integration'});
  const state = globalThis as typeof globalThis & {ajDb?:PrismaClient};
  const old = state.ajDb;
  t.after(()=>{state.ajDb=old;process.env=env;});
  let broker='one';
  let removed='';
  const accounts:string[]=[];
  let pending='', callback='', linked='';
  let mailbox='one';
  let sending = false, sentCount = 0, failedSend = false, archived = false;
  let queriedAttachments = false;
  const attempts = new Map<string,{result:string|null}>();
  const keyFor = ({userId,requestId}:{userId:string;requestId:string})=>userId+'/'+requestId;
  state.ajDb={
    oauthResource:{findFirst:async()=>null,findMany:async()=>[],create:async()=>({})},
    accessGrant:{findUnique:async()=>({role:'ADMIN',enabled:true,productLines:[]})},
    document:{findMany:async({where}:{where:{policy:{ownerEmail:string;client:{OR:unknown[]}}}})=>{
      queriedAttachments=true;
      assert.equal(where.policy.ownerEmail,broker+'@example.org');
      assert.ok(JSON.stringify(where.policy.client.OR).includes('respuestas@example.org'));
      return [];
    }},
    gmailReplyAttempt:{
      findUnique:async({where}:{where:{userId_requestId:Parameters<typeof keyFor>[0]}})=>attempts.get(keyFor(where.userId_requestId)),
      createMany:async({data:[key]}:{data:Parameters<typeof keyFor>})=>{
        const id = keyFor(key);
        if (attempts.has(id)) return {count:0};
        attempts.set(id,{result:null});
        return {count:1};
      },
      update:async({where,data}:{where:{userId_requestId:Parameters<typeof keyFor>[0]};data:{result:string}})=>attempts.set(keyFor(where.userId_requestId),data),
    },
    gmailConnection:{
      upsert:async({create}:{create:{connectNonce:string}})=>{pending=create.connectNonce;},
      findFirst:async({where}:{where:{connectNonce:string;userId:string}})=>pending===where.connectNonce && where.userId==='one' ? {} : null,
      updateMany:async({data}:{data:{accountId:string}})=>{linked=data.accountId;pending='';return {count:1};},
      findUnique:async({where}:{where:{userId:string}})=>({accountId:where.userId+'-google'}),
      deleteMany:async({where}:{where:{userId:string}})=>{removed=where.userId;},
    },
    authAccount:{findFirst:async({where}:{where:{userId:string;id:string}})=>{
      if (!where.id) return {id:where.userId+'-google',scope:sending ? gmailScope+','+gmailSendScope : gmailScope,refreshToken:'mock'};
      assert.equal(where.id,where.userId+'-google');
      accounts.push(where.userId);
      return {id:where.id,scope:sending ? gmailScope+','+gmailSendScope : gmailScope,refreshToken:'mock'};
    }},
  } as unknown as PrismaClient;
  const {getAuth}=await import('../src/lib/auth');
  const auth=getAuth()!;
  t.mock.method(auth.api,'getSession',async()=>({user:{id:broker,email:broker+'@example.org',emailVerified:true}}));
  t.mock.method(auth.api,'getAccessToken',async({body}:{body:{accountId:string}})=>({accessToken:body.accountId}));
  t.mock.method(auth.api,'linkSocialAccount',async({body}:{body:{scopes:string[];callbackURL:string;loginHint:string;additionalParams:Record<string,string>}})=>{
    assert.deepEqual(body.scopes,sending?[gmailScope,gmailSendScope]:[gmailScope]);
    assert.equal(body.loginHint,'one@example.org');
    assert.equal(body.additionalParams.access_type,'offline');
    callback=body.callbackURL;
    return {url:'https://accounts.google.com/o/oauth2/v2/auth'};
  });
  t.mock.method(globalThis,'fetch',async(_url:unknown,init:RequestInit)=>{
    assert.equal(new Headers(init.headers).get('authorization'),'Bearer '+broker+'-google');
    if (String(_url).includes('/profile?')) return Response.json({emailAddress:mailbox+'@example.org'});
    if (String(_url).includes('/messages/send')) {
      sentCount++;
      return failedSend ? Response.json({error:{}},{status:503}) : Response.json({id:'sent123',threadId:'thread123'});
    }
    if (String(_url).includes('/messages/'+base.id)) {
      return Response.json({...base,labelIds:archived?[]:base.labelIds,threadId:'thread123',payload:{headers:replyHeaders}});
    }
    return Response.json({messages:[]});
  });
  const {POST}=await import('../src/app/api/gmail/messages/route');
  const {DELETE,POST:connect}=await import('../src/app/api/gmail/route');
  const {GET:finish}=await import('../src/app/api/gmail/connected/route');
  const req=(user:string,extra:Record<string,string>={},method='POST')=>new Request('https://example.org/api/gmail/messages',{
    method,headers:{origin:'https://example.org','X-AJ-User':user,...extra},body:JSON.stringify({q:''}),
  });
  assert.equal((await POST(req('one',{authorization:'Bearer integration'}))).status,403);
  assert.equal((await POST(req('one',{origin:'https://other.example.org'}))).status,403);
  const start=await connect(new Request('https://example.org/api/gmail',{method:'POST',headers:{origin:'https://example.org','X-AJ-User':'one'}}));
  assert.equal(start.status,200);
  const finishResult=async()=>new URL((await finish(new Request(callback))).headers.get('location')!).searchParams.get('result');
  assert.ok(pending && callback && !callback.includes(pending));
  broker='two';
  assert.equal(await finishResult(),'reconnect');
  broker='one';
  mailbox='two';
  assert.equal(await finishResult(),'GMAIL_MISMATCH');
  assert.equal(linked,'');
  mailbox='one';
  assert.equal(await finishResult(),'connected');
  assert.equal(linked,'one-google');
  assert.equal(await finishResult(),'reconnect');
  assert.equal((await POST(req('one'))).status,200);
  broker='two';
  assert.equal((await POST(req('one'))).status,403);
  const res=await POST(req('two'));
  assert.equal(res.status,200);
  assert.match(res.headers.get('cache-control')!,/no-store/);
  assert.deepEqual(accounts,['one','two']);
  assert.equal((await DELETE(req('two',{},'DELETE'))).status,204);
  assert.equal(removed,'two');

  const {POST:reply} = await import('../src/app/api/gmail/reply/route');
  const submission = (user:string, key='a4f64b24-e31a-45e1-bf39-9e37199bd284', authorization?:string) => new Request('https://example.org/api/gmail/reply',{
    method:'POST',headers:{origin:'https://example.org','X-AJ-User':user,...(authorization ? {authorization} : {})},
    body:JSON.stringify({id:base.id,requestId:key,text:'Respuesta revisada'}),
  });
  assert.equal((await reply(submission('one'))).status,403);
  assert.equal((await reply(submission('two',undefined,'Bearer integration'))).status,403);
  assert.equal((await reply(submission('two'))).status,403);
  assert.equal(sentCount,0);
  sending = true;
  broker='one';
  const upgrade = await connect(new Request('https://example.org/api/gmail?send=1',{method:'POST',headers:{origin:'https://example.org','X-AJ-User':'one'}}));
  assert.equal(upgrade.status,200);
  assert.equal(await finishResult(),'send_connected');
  const responses = await Promise.all([reply(submission('one')),reply(submission('one'))]);
  assert.ok(responses.some(response=>response.ok));
  assert.equal(sentCount,1);
  assert.equal((await (await reply(submission('one'))).json()).result,'sent');
  assert.equal(sentCount,1);
  archived = true;
  assert.equal((await reply(submission('one','f856d21a-9fa9-4c4c-a30d-3d75be77fd7e'))).status,404);
  assert.equal(sentCount,1);
  archived = false;
  failedSend = true;
  const uncertain = ()=>reply(submission('one','53798c75-194b-4e8d-9a31-fecc2dad0683'));
  assert.equal((await (await uncertain()).json()).error,'GMAIL_SEND_UNKNOWN');
  assert.equal((await (await uncertain()).json()).error,'GMAIL_SEND_UNKNOWN');
  assert.equal(sentCount,2);
  const documentRequest=(verified:boolean)=>new Request('https://example.org/api/gmail/reply',{
    method:'POST',headers:{origin:'https://example.org','X-AJ-User':'one'},
    body:JSON.stringify({id:base.id,requestId:'9b333d75-5f0a-4182-a07c-7a259855300b',text:'Adjunto',documentIds:['otra-poliza'],...(verified?{verifiedDocuments:true}:{})}),
  });
  assert.equal((await (await reply(documentRequest(false))).json()).error,'GMAIL_DOCUMENT_CONFIRM');
  assert.equal((await (await reply(documentRequest(true))).json()).error,'GMAIL_DOCUMENT_NOT_ALLOWED');
  assert.ok(queriedAttachments);
  assert.equal(sentCount,2);
  failedSend = false;
  const form = new FormData();
  form.set('payload',JSON.stringify({id:base.id,requestId:'4c05c333-4afd-469b-b082-ce610df7c6cc',text:'**Recibo**',rich:true,
    files:[{id:'a4f64b24-e31a-45e1-bf39-9e37199bd284',inline:false}]}));
  form.append('attachment',new File(['%PDF-simulado'],'recibo.pdf',{type:'application/pdf'}));
  const withFile=await reply(new Request('https://example.org/api/gmail/reply',{
    method:'POST',headers:{origin:'https://example.org','X-AJ-User':'one'},body:form,
  }));
  assert.equal(withFile.status,200);
  assert.equal(sentCount,3);
});
