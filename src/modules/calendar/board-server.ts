import 'server-only';
import type { Actor } from '@/lib/api';
import { getDb } from '@/lib/db';
import { getAreaDb } from '@/modules/areas/db';
import { normalizeEmail } from '@/lib/access-policy';
import { CalendarError, sharedReadScope } from './schema';
import { safeGoogleLink, type GoogleEvent } from './google';
import { boardRange, dateAt, dayKey, shift, timed, type GoogleOverlay, type Schedule, type ScheduleItem } from './board';

const calendarGrant=async(id:string,headers:Headers)=>(await import('./server')).calendarGrant(id,headers);
type Viewer = Actor & { id:string; email:string };
type Person = {id:string;email:string;name:string;own:boolean};
const cap=2000;
export async function roster(actor:Viewer,db=getDb()):Promise<Person[]> {
  const people=[{id:actor.id,email:normalizeEmail(actor.email),name:actor.name,own:true}];
  // Broker accounts also have ADMIN. Only the platform administrator can aggregate portfolios.
  if(actor.role!=='SUPERADMIN')return people;
  const grants=await db.accessGrant.findMany({where:{enabled:true,role:{in:['ADMIN','USER']}},select:{email:true},orderBy:{email:'asc'}});
  const emails=grants.map(g=>normalizeEmail(g.email)).filter(email=>email!==people[0].email);
  if(!emails.length)return people;
  const users=await db.authUser.findMany({where:{email:{in:emails,mode:'insensitive'},emailVerified:true},select:{id:true,name:true,email:true}});
  for(const email of emails){
    const user=users.find(u=>normalizeEmail(u.email)===email);
    if(user)people.push({id:user.id,email,name:user.name,own:false});
  }
  return people;
}

export async function workSchedule(actor:Viewer,month:string,base=getDb()):Promise<Schedule>{
  const db=getAreaDb(actor,base);
  const users=await roster(actor,base);
  const {first,until,from,to}=boardRange(month);
  const ownerEmail={in:users.map(p=>p.email),mode:'insensitive' as const};
  const dates={gte:dateAt(first),lt:dateAt(until)};
  const policyInfo={id:true,number:true,clientId:true,ownerEmail:true,client:{select:{name:true}}};
  const [meetings,activities,payments,renewals]=await Promise.all([
    db.calendarMeeting.findMany({where:{userId:{in:users.map(p=>p.id)},status:'SYNCED',startAt:{lt:to},endAt:{gt:from}},
      select:{userId:true,title:true,startAt:true,endAt:true,googleUrl:true},orderBy:{startAt:'asc'},take:cap+1}),
    db.activity.findMany({where:{ownerEmail,archivedAt:null,status:'PENDING',dueDate:dates},
      select:{title:true,id:true,ownerEmail:true,dueDate:true,clientId:true,policyId:true,claimId:true,prospectId:true},orderBy:{dueDate:'asc'},take:cap+1}),
    db.payment.findMany({where:{dueDate:dates,archivedAt:null,status:{in:['PENDING','OVERDUE']},
      policy:{ownerEmail,archivedAt:null,status:{not:'CANCELLED'},client:{archivedAt:null}}},
      select:{id:true,dueDate:true,policy:{select:policyInfo}},orderBy:{dueDate:'asc'},take:cap+1}),
    db.policy.findMany({where:{ownerEmail,archivedAt:null,status:'ACTIVE',endDate:dates,client:{archivedAt:null},nextPolicy:null,
      renewalPreparation:{isNot:{status:{in:['RENEWED','NOT_RENEWED']}}}},
      select:{...policyInfo,endDate:true},orderBy:{endDate:'asc'},take:cap+1}),
  ]);
  const items:ScheduleItem[]=[];
  const ids=new Map(users.map(p=>[p.email,p.id]));
  const owner=(email:string|null)=>ids.get(normalizeEmail(email??''));
  for(const m of meetings.slice(0,cap)){
    const mine=m.userId===actor.id;
    items.push({kind:'meeting',owner:m.userId,title:mine?m.title:'Reunión AJ',...timed(m.startAt.toISOString(),m.endAt.toISOString()),
      href:mine?safeGoogleLink(m.googleUrl??undefined)??undefined:undefined});
  }
  for(const a of activities.slice(0,cap)){
    const id=owner(a.ownerEmail);
    const privateTask=id!==actor.id&&!a.clientId&&!a.policyId&&!a.claimId&&!a.prospectId;
    if(id&&a.dueDate)items.push({kind:'activity',owner:id,day:dayKey(a.dueDate),title:privateTask?'Actividad privada':a.title,href:privateTask?undefined:'/crm/actividades?open='+encodeURIComponent(a.id)});
  }
  for(const row of payments.slice(0,cap)){
    const p=row.policy,id=owner(p.ownerEmail);
    if(id)items.push({kind:'payment',owner:id,day:dayKey(row.dueDate),title:p.client.name+' · '+p.number,
      href:'/crm/clientes/'+encodeURIComponent(p.clientId)+'?recibo='+encodeURIComponent(row.id)+'#pagos-'+encodeURIComponent(p.id)});
  }
  for(const p of renewals.slice(0,cap)){
    const id=owner(p.ownerEmail);
    if(id)items.push({kind:'renewal',owner:id,day:dayKey(p.endDate),title:p.client.name+' · '+p.number,href:'/crm/clientes/'+encodeURIComponent(p.clientId)});
  }
  return {people:users.map(({id,name,own})=>({id,name,own})),items,partial:[meetings,activities,payments,renewals].some(rows=>rows.length>cap)};
}

export function externalEvent(event:GoogleEvent & {visibility?:string},person:Person):ScheduleItem|null {
  const flags=event.extendedProperties?.private;
  // Private extended properties can be absent when Google returns another calendar's copy.
  if(!person.own&&/^[0-9a-f]{64}$/.test(event.id)&&/^(Pago|Renovación) · /.test(event.summary??''))return null;
  if(event.status==='cancelled'||flags?.sistemaAjId||flags?.sistemaAjPayment||flags?.sistemaAjRenewal)return null;
  const {start,end}=event;
  const time=start?.date&&end?.date?{day:start.date,lastDay:shift(end.date,-1)}:
    start?.dateTime&&end?.dateTime?timed(start.dateTime,end.dateTime):null;
  if(!time)return null;
  const masked=!person.own&&['private','confidential'].includes(event.visibility??'');
  return {...time,kind:'google',owner:person.id,title:masked?'Ocupado':event.summary?.slice(0,200)||'Ocupado',
    href:masked?undefined:safeGoogleLink(event.htmlLink)??undefined};
}

// Shared calendars use the viewer's Google authorization and Google's own sharing restrictions.
export async function googleSchedule(actor:Viewer,month:string,headers:Headers,grant=calendarGrant,team=roster):Promise<GoogleOverlay>{
  const {from,to}=boardRange(month);
  const {google,scope}=await grant(actor.id,headers);
  const shared=actor.role==='SUPERADMIN'&&scope?.split(/[ ,]+/).some(s=>[sharedReadScope,'https://www.googleapis.com/auth/calendar.events','https://www.googleapis.com/auth/calendar'].includes(s));
  const users=shared?await team(actor):[{id:actor.id,email:actor.email,name:actor.name,own:true}];
  const out:GoogleOverlay={items:[],missing:[],partial:false,needsScope:actor.role==='SUPERADMIN'&&!shared};
  // Bound concurrent work even when the roster grows.
  for(let i=0;i<users.length;i+=3)await Promise.all(users.slice(i,i+3).map(async person=>{
    try{
      const result=await google.listWindow(person.own?'primary':person.email,from,to);
      out.partial ||= result.partial;
      for(const event of result.events){
        const item=externalEvent(event,person);
        if(item)out.items.push(item);
      }
    }catch(error){
      if(person.own)out.ownError=error instanceof CalendarError?error.code:'CALENDAR_UNAVAILABLE';
      else out.missing.push(person.name);
    }
  }));
  return out;
}
