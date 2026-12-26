import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PrismaClient } from '../../src/generated/prisma/client';
import { externalEvent, googleSchedule, roster, workSchedule } from '../../src/modules/calendar/board-server';
import { boardRange, byDay, shiftMonth, timed } from '../../src/modules/calendar/board';
import { calendarScope, sharedReadScope } from '../../src/modules/calendar/schema';
import { calendarGoogle } from '../../src/modules/calendar/google';

const admin={id:'admin',name:'Admin',email:'admin@example.invalid',role:'SUPERADMIN' as const};
const broker={id:'broker',name:'Broker',email:'broker@example.invalid',role:'ADMIN' as const,productLines:['AUTO']};
const shared={...broker,own:false};
const day='2028-02-29', dueDate=new Date(day);
const sample={id:'event',summary:'Demo',start:{date:day},end:{date:'2028-03-02'},htmlLink:'https://calendar.google.com/event'};
test('CDMX month covers complete weeks, leap years and midnight boundaries',()=>{
 const r=boardRange('2028-02');
 assert.equal(r.first,'2028-01-31');assert.equal(r.until,'2028-03-06');
 assert.equal(r.from.toISOString(),'2028-01-31T06:00:00.000Z');
 assert.equal(shiftMonth('2028-01-31',1),day);
 assert.equal(shiftMonth('2027-12-31',1),'2028-01-31');
 assert.throws(()=>boardRange('2028-00'));
 const time=timed('2028-03-01T05:30:00Z','2028-03-01T06:00:00Z');
 assert.deepEqual(time,{day,lastDay:day,clock:'23:30',endClock:'00:00'});
 const days=byDay([externalEvent(sample,shared)!],r.first,r.until);
 assert.equal(days.size,35);assert.equal(days.get(day)?.length,1);
 assert.equal(days.get('2028-03-01')?.length,1);assert.equal(days.get('2028-03-02')?.length,0);
});
test('private events have no title or link and AJ-generated events are not duplicated',()=>{
 const item=externalEvent({...sample,visibility:'private'},shared);
 assert.equal(item?.title,'Ocupado');assert.equal(item?.href,undefined);
 assert.equal(externalEvent({...sample,status:'cancelled'},shared),null);
 assert.equal(externalEvent({...sample,htmlLink:'https://invalid.test'},shared)?.href,undefined);
 for(const flag of ['sistemaAjId','sistemaAjPayment','sistemaAjRenewal'])
   assert.equal(externalEvent({...sample,extendedProperties:{private:{[flag]:'1'}}},shared),null);
});
test('only superadmin sees the verified team. Other meetings and unlinked tasks stay private',async()=>{
 const policy={id:'p',number:'A',ownerEmail:broker.email,clientId:'c',client:{name:'Ejemplo'},endDate:dueDate};
 let reads=0;
 const db={
   accessGrant:{findMany:async({where}:{where:{enabled:boolean}})=>{reads++;assert.equal(where.enabled,true);return [broker,{email:'unknown@example.invalid'}];}},
   authUser:{findMany:async({where}:{where:{emailVerified:boolean}})=>{assert.ok(where.emailVerified);return [broker];}},
   calendarMeeting:{findMany:async()=>[{userId:broker.id,title:'Privada',startAt:dueDate,endAt:new Date(+dueDate+3600000),googleUrl:sample.htmlLink}]},
   activity:{findMany:async()=>[{ownerEmail:broker.email,id:'act',title:'Confidencial',dueDate}]},
   payment:{findMany:async()=>[{id:'r',dueDate,policy}]},
   policy:{findMany:async()=>[policy]}
 } as unknown as PrismaClient;
 assert.equal((await roster(broker,db)).length,1);assert.equal(reads,0);
 const mine=await workSchedule(broker,'2028-02',db);
 assert.equal(mine.items[0].title,'Privada');assert.equal(reads,0);
 const all=await workSchedule(admin,'2028-02',db);
 assert.equal(all.people.length,2);assert.equal(all.items.length,4);
 assert.equal(all.items[0].href,undefined);assert.equal(all.items[1].href,undefined);
 assert.doesNotMatch(JSON.stringify(all),/Privada|Confidencial|@example/);
 assert.match(all.items[2].href!,/recibo=r/);
 assert.equal(all.items[3].kind,'renewal');
});
test('a rejected primary calendar does not discard granted calendars',async()=>{
 const google=calendarGoogle('fixture',async url=>String(url).includes('/primary/')
    ?Response.json({error:{errors:[{reason:'insufficientPermissions'}]}},{status:403})
    :Response.json({items:[sample]}));
 const result=await googleSchedule(admin,'2028-02',new Headers(),async()=>({google,scope:sharedReadScope}),async()=>[{...admin,own:true},shared]);
 assert.equal(result.ownError,'CALENDAR_PERMISSION');
 assert.deepEqual(result.items.map(item=>item.owner),[broker.id]);
 assert.deepEqual(result.missing,[]);
});

test('shared reads use only viewer grant, handle pagination and tolerate denied calendars',async()=>{
 const urls:URL[]=[], grants:string[]=[];
 const google=calendarGoogle('fixture',async (url,init)=>{
  const query=new URL(String(url));urls.push(query);
  assert.equal(init?.method,'GET');
  if(query.pathname.includes('broker%40'))return Response.json({}, {status:403});
  return Response.json(query.searchParams.has('pageToken')?{items:[sample]}:{nextPageToken:'page2'});
 });
 const team=async()=>[{...admin,own:true},shared];
 const grant=async(id:string)=>{grants.push(id);return {google,scope:calendarScope+' '+sharedReadScope};};
 const result=await googleSchedule(admin,'2028-02',new Headers(),grant,team);
 assert.deepEqual(grants,['admin']);assert.deepEqual(result.missing,['Broker']);assert.equal(result.items.length,1);
 assert.equal(urls.length,3);urls.length=0;
 await googleSchedule(broker,'2028-02',new Headers(),grant,team);
 assert.ok(urls.every(u=>u.pathname.endsWith('/primary/events')));
 const restricted=await googleSchedule(admin,'2028-02',new Headers(),async()=>({google,scope:calendarScope}),team);
 assert.equal(restricted.needsScope,true);
 assert.ok(urls.every(u=>u.pathname.endsWith('/primary/events')));
});
