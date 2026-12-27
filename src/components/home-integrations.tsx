import 'server-only';
import { Suspense, type ReactNode } from 'react';
import { headers } from 'next/headers';
import Link from 'next/link';
import { FiArrowUpRight } from 'react-icons/fi';
import { getDb } from '@/lib/db';
import { hasRole } from '@/lib/access-policy';
import type { requireUser } from '@/lib/session';
import { grant } from '@/modules/gmail/server';
import { driveCredentials } from '@/modules/drive/server';
import { driveLink } from '@/modules/drive/rules';
import { calendarCredentials } from '@/modules/calendar/server';
import { safeGoogleLink } from '@/modules/calendar/google';
import { channelCredentials, ownChannels } from '@/modules/whatsapp/channels';
import { whatsappEnabled } from '@/modules/whatsapp/availability';
import { GmailBrandIcon, GoogleCalendarBrandIcon, GoogleDriveBrandIcon, WhatsAppBrandIcon } from './brand-icons';

type Viewer = Awaited<ReturnType<typeof requireUser>>;
type Service = 'gmail' | 'calendar' | 'drive' | 'whatsapp';
type Row = { id:string; title:string; description?:string; date?:string; href?:string };
type State = { status:'ready'; rows:Row[] } | {status:'connect'|'paused'|'renew'|'error'|'loading'};

const services = {
  gmail: { title:'Gmail', icon:GmailBrandIcon, href:'/gmail', detail:'Últimos correos de Recibidos', connect:'Conectar Gmail', empty:'Tu bandeja está vacía.' },
  calendar: { title:'Google Calendar', icon:GoogleCalendarBrandIcon, href:'/agenda', detail:'Próximos eventos', connect:'Conectar calendario', empty:'No tienes eventos próximos en tu calendario principal.' },
  drive: { title:'Google Drive', icon:GoogleDriveBrandIcon, href:'/drive', detail:'Archivos nuevos en la carpeta vinculada', connect:'Conectar Drive', empty:'No hay archivos en la raíz de esta carpeta.' },
  whatsapp: { title:'WhatsApp', icon:WhatsAppBrandIcon, href:'/whatsapp', detail:'Conversaciones recientes', connect:'Configurar WhatsApp', empty:'Aún no tienes conversaciones.' },
} satisfies Record<Service,{title:string; icon:React.ElementType; href:string; detail:string; connect:string; empty:string}>;

const labels = { ready:'Conectado', connect:'Sin conectar', paused:'En pausa', renew:'Requiere reconexión', error:'No disponible', loading:'Consultando' };
const dateFormat = new Intl.DateTimeFormat('es-MX',{day:'numeric',month:'short',timeZone:'America/Mexico_City'});
const timeFormat = new Intl.DateTimeFormat('es-MX',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit',timeZone:'America/Mexico_City'});
const dateLabel = (value:string|number|Date) => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? dateFormat.format(date) : undefined;
};

async function summary(service:Service, user:Viewer):Promise<State> {
  const db = getDb();
  try {
    if (service === 'gmail') {
      const link = await db.gmailConnection.findUnique({where:{userId:user.id},select:{accountId:true}});
      if (!link?.accountId) return {status:'connect'};
      const {gmail} = await grant({headers:await headers(),signal:AbortSignal.timeout(6500)},user.id,link.accountId);
      const {messages} = await gmail.list('',undefined,3);
      return {status:'ready',rows:messages.map(message=>({
        id:message.id,title:message.subject,description:message.from,date:dateLabel(message.date),
      }))};
    }
    if (service === 'calendar') {
      const link = await db.calendarConnection.findUnique({where:{userId:user.id},select:{enabled:true}});
      if (!link?.enabled) return {status:'connect'};
      const google = await calendarCredentials(user.id,await headers(),false);
      const events = await google.upcoming(new Date());
      return {status:'ready',rows:events.filter(event=>event.status!=='cancelled').map(event=>{
        const start = event.start?.dateTime;
        const time = start ? Date.parse(start) : NaN;
        return {id:event.id,title:event.summary || 'Evento sin título',
          date:Number.isFinite(time) ? timeFormat.format(time) : event.start?.date?.split('-').reverse().join('/'),
          href:safeGoogleLink(event.htmlLink) ?? undefined};
      })};
    }
    if (service === 'drive') {
      const {google} = await driveCredentials(user.id,await headers());
      const files = await google.recentFiles();
      return {status:'ready',rows:files.map(file=>({
        id:file.id,title:file.name,date:file.createdTime ? dateLabel(file.createdTime) : undefined,
        href:driveLink(file.id,file.resourceKey),
      }))};
    }
    if (!whatsappEnabled()) return {status:'paused'};
    const channels = await ownChannels(user);
    const numbers = channels.flatMap(channel=>{
      const credentials = channelCredentials(channel);
      return credentials ? [credentials.phoneNumberId] : [];
    });
    if (!numbers.length) return {status:'connect'};
    const conversations = await db.whatsAppConversation.findMany({
      where:{phoneNumberId:{in:numbers}},orderBy:{lastMessageAt:'desc'},take:3,
      select:{id:true,displayName:true,lastMessageAt:true},
    });
    return {status:'ready',rows:conversations.map(row=>({
      id:row.id,title:row.displayName,date:dateLabel(row.lastMessageAt),href:'/whatsapp?conversation='+encodeURIComponent(row.id),
    }))};
  } catch (error) {
    const code = (error as {code?:string})?.code ?? '';
    if (code.endsWith('_NOT_CONNECTED')) return {status:'connect'};
    if (code.endsWith('_RECONNECT') || code === 'DRIVE_ACCESS_DENIED' || code === 'CALENDAR_PERMISSION') return {status:'renew'};
    return {status:'error'};
  }
}

function Card({service,state}:{service:Service;state:State}) {
  const {title,icon:Icon,href,detail,connect,empty} = services[service];
  const headingId = 'home-integration-' + service;
  const action = {ready:'Ver todo',connect,renew:'Reconectar',paused:'Ver estado',error:'Abrir integración',loading:''}[state.status];
  return <article className="home-connection" aria-labelledby={headingId}>
    <header>
      <span className="home-connection-icon"><Icon aria-hidden="true"/></span>
      <div><h3 id={headingId}>{title}</h3><span className="home-connection-status" data-status={state.status}>{labels[state.status]}</span></div>
      {action && <Link className="home-connection-action" href={href} prefetch={false} aria-label={action+' · '+title}>{action}<FiArrowUpRight aria-hidden="true"/></Link>}
    </header>
    {state.status === 'ready' ? <>
      <p className="home-connection-detail">{detail}</p>
      {state.rows.length ? <ul>{state.rows.map(row=><li key={row.id}>
        <div>{row.href ? <a href={row.href} target={row.href.startsWith('https:') ? '_blank' : undefined} rel="noreferrer">{row.title}</a> : <strong>{row.title}</strong>}
          {row.description && <span>{row.description}</span>}</div>
        {row.date && <span className="home-connection-date">{row.date}</span>}
      </li>)}</ul> : <p className="home-connection-empty">{empty}</p>}
    </> : <p className="home-connection-empty">{({
      connect: 'Vincula tu cuenta para consultar '+detail.toLowerCase()+' desde Inicio.',
      renew:'Vuelve a autorizar el acceso desde la integración.',
      error:'No pudimos consultar esta integración.',
      paused:'La bandeja de WhatsApp está desactivada.',
      loading:'Cargando resumen…',
    })[state.status]}</p>}
  </article>;
}

async function ConnectedCard({service,user}:{service:Service;user:Viewer}) {
  return <Card service={service} state={await summary(service,user)}/>;
}

export function HomeIntegrations({user}:{user:Viewer}):ReactNode {
  const visible: Service[] = hasRole(user.role,'ADMIN') ? ['gmail','calendar','drive','whatsapp'] : ['calendar','whatsapp'];
  return <section className="home-integrations" aria-labelledby="home-integration-title">
    <h2 id="home-integration-title">Integraciones</h2>
    <div className="home-connection-grid">{visible.map(service=><Suspense key={service} fallback={<Card service={service} state={{status:'loading'}}/>}>
      <ConnectedCard service={service} user={user}/>
    </Suspense>)}</div>
  </section>;
}
