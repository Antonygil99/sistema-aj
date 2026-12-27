import '../scripts/server-test-loader.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gmailClient,gmailScope,inboxRequest} from '../src/modules/gmail/google';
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
  state.ajDb={
    oauthResource:{findFirst:async()=>null,findMany:async()=>[],create:async()=>({})},
    accessGrant:{findUnique:async()=>({role:'ADMIN',enabled:true,productLines:[]})},
    gmailConnection:{
      upsert:async({create}:{create:{connectNonce:string}})=>{pending=create.connectNonce;},
      findFirst:async({where}:{where:{connectNonce:string;userId:string}})=>pending===where.connectNonce && where.userId==='one' ? {} : null,
      updateMany:async({data}:{data:{accountId:string}})=>{linked=data.accountId;pending='';return {count:1};},
      findUnique:async({where}:{where:{userId:string}})=>({accountId:where.userId+'-google'}),
      deleteMany:async({where}:{where:{userId:string}})=>{removed=where.userId;},
    },
    authAccount:{findFirst:async({where}:{where:{userId:string;id:string}})=>{
      if (!where.id) return {id:where.userId+'-google',scope:gmailScope,refreshToken:'mock'};
      assert.equal(where.id,where.userId+'-google');
      accounts.push(where.userId);
      return {id:where.id,scope:gmailScope,refreshToken:'mock'};
    }},
  } as unknown as PrismaClient;
  const {getAuth}=await import('../src/lib/auth');
  const auth=getAuth()!;
  t.mock.method(auth.api,'getSession',async()=>({user:{id:broker,email:broker+'@example.org',emailVerified:true}}));
  t.mock.method(auth.api,'getAccessToken',async({body}:{body:{accountId:string}})=>({accessToken:body.accountId}));
  t.mock.method(auth.api,'linkSocialAccount',async({body}:{body:{scopes:string[];callbackURL:string;loginHint:string;additionalParams:Record<string,string>}})=>{
    assert.deepEqual(body.scopes,[gmailScope]);
    assert.equal(body.loginHint,'one@example.org');
    assert.equal(body.additionalParams.access_type,'offline');
    callback=body.callbackURL;
    return {url:'https://accounts.google.com/o/oauth2/v2/auth'};
  });
  t.mock.method(globalThis,'fetch',async(_url:unknown,init:RequestInit)=>{
    assert.equal(new Headers(init.headers).get('authorization'),'Bearer '+broker+'-google');
    if (String(_url).includes('/profile?')) return Response.json({emailAddress:mailbox+'@example.org'});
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
});
