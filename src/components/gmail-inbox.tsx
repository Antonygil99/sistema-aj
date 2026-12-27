'use client';
import { useEffect, useState } from 'react';
import { FiArrowLeft, FiChevronLeft, FiChevronRight, FiExternalLink, FiInbox, FiLock, FiRefreshCw, FiSearch, FiX } from 'react-icons/fi';
import type { InboxPage, Letter } from '@/modules/gmail/google';
import { useConfirm } from './ui/confirm';
import { GmailBrandIcon } from './brand-icons';

type Props = { userId:string; email:string; connected:boolean; result?:string };
const errors: Record<string,string> = {
  denied:'No se completó la autorización. Vuelve a intentarlo con tu cuenta del CRM.',
  reconnect:'La solicitud venció. Inicia otra conexión desde aquí.',
  GMAIL_DISABLED:'El administrador debe habilitar Gmail API en el proyecto de Google Cloud.',
  GMAIL_MISMATCH:'Elige la misma cuenta de Google que usas para iniciar sesión en AJ.',
  GMAIL_RECONNECT:'Vuelve a conectar tu cuenta y acepta el permiso de lectura de Gmail.',
  GMAIL_DISCONNECTED:'Esta cuenta se desconectó de AJ.',
  GMAIL_QUERY:'No pudimos consultar esa página. Vuelve a buscar desde el inicio.',
  GMAIL_LIMIT:'Google ha limitado las consultas. Inténtalo de nuevo en unos minutos.',
  NOT_IN_INBOX:'Este mensaje ya no está en Recibidos. Actualiza la bandeja.',
  SESSION_REQUIRED:'La sesión cambió. Recarga la página para continuar.',
  UNAUTHORIZED:'Tu sesión venció. Vuelve a iniciar sesión.',
};
function problem(code:string) {
  return Object.hasOwn(errors,code) ? errors[code] : 'No pudimos consultar Gmail. Inténtalo de nuevo.';
}

type Query = { q:string; history:string[] };
function useMail<T>(userId:string, body:string) {
  const [data,setData] = useState<T>();
  const [error,setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    async function load() {
      const response = await fetch('/api/gmail/messages',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','X-AJ-User':userId},body,signal});
      const value = await response.json();
      if (signal.aborted) return;
      if (response.ok) setData(value);
      else setError(value?.error || 'GMAIL_UNAVAILABLE');
    }
    load().catch(() => { if (!signal.aborted) setError('GMAIL_UNAVAILABLE'); });
    return () => controller.abort();
  },[userId,body]);
  return {data,error};
}

function Reader({id,userId,email,back}:{id:string;userId:string;email:string;back:()=>void}) {
  const {data,error} = useMail<Letter>(userId,JSON.stringify({id}));
  return <article className="gm-reader" aria-label="Mensaje">
    <button className="gm-action" onClick={back}><FiArrowLeft/> Volver a Recibidos</button>
    {error ? <p role="alert">{problem(error)}</p> : !data ? <p role="status">Abriendo mensaje…</p> : <>
      <h2>{data.subject}</h2>
      <p className="gm-from">{data.from}</p>
      <p>{new Date(data.date).toLocaleString('es-MX',{dateStyle:'long',timeStyle:'short'})}</p>
      <div className="gm-text" dir="auto">{data.text || 'Este mensaje no tiene texto disponible. Puedes ver el formato original en Gmail.'}</div>
      {data.truncated && <p>Vista parcial. Abre Gmail para ver el resto.</p>}
      {!!data.attachments.length && <><h3>Adjuntos en Gmail</h3><ul>{data.attachments.map((name,i)=><li key={i}>{name}</li>)}</ul></>}
      <a className="gm-action" href={'https://mail.google.com/mail/?authuser='+encodeURIComponent(email)+'#all/'+id} target="_blank" rel="noreferrer">Abrir original en Gmail <FiExternalLink/></a>
    </>}
  </article>;
}

function MailList({email,userId,query,change,connect,busy}:Pick<Props,'email'|'userId'> & {query:Query;change:(q:Query)=>void;connect:()=>void;busy:boolean}) {
  const {q,history} = query;
  const {data,error} = useMail<InboxPage>(userId,JSON.stringify({q,pageToken:history.at(-1)}));
  const [id,select] = useState('');
  const next = data?.nextPageToken;
  if (error) return <div className="gm-empty" role="alert"><p>{problem(error)}</p>
    {['GMAIL_RECONNECT','GMAIL_DISCONNECTED'].includes(error) ? <button className="button" onClick={connect} disabled={busy}>Reconectar Gmail</button> :
    <button className="gm-action" onClick={()=>location.reload()}>Recargar</button>}</div>;
  if (!data) return <p className="gm-empty" role="status">Consultando Recibidos…</p>;
  return <div className="gm-split" data-reading={!!id}>
    <div className="gm-index">
      <div className="gm-pages">
        <span>{q ? 'Resultados' : 'Recibidos'} · Página {history.length+1}</span>
        <button aria-label="Página anterior" disabled={!history.length} onClick={()=>change({q,history:history.slice(0,-1)})}><FiChevronLeft/></button>
        <button aria-label="Página siguiente" disabled={!next} onClick={()=>next && change({q,history:[...history,next]})}><FiChevronRight/></button>
      </div>
      <div className="gm-rows">
        {!data.messages.length && <p className="gm-empty">{q ? 'Sin coincidencias en Recibidos.' : 'No hay mensajes en esta página.'}</p>}
        {data.messages.map(row=><button key={row.id} className="gm-row" aria-current={id===row.id} onClick={()=>select(row.id)}>
          <span className="gm-line">{row.unread && <i role="img" aria-label="Sin leer"/>}<strong>{row.from}</strong>
            <time>{new Date(row.date).toLocaleDateString('es-MX',{day:'numeric',month:'short'})}</time></span>
          <span className="gm-subject">{row.subject}</span>
          {row.snippet && <span className="gm-snippet">{row.snippet}</span>}
        </button>)}
      </div>
    </div>
    {id ? <Reader key={id} id={id} userId={userId} email={email} back={()=>select('')}/> :
     <div className="gm-empty"><FiInbox size={30}/><h2>Selecciona un correo</h2><p>Leerlo aquí conserva su estado en Gmail.</p></div>}
  </div>;
}

export function GmailInbox({userId,email,connected,result}:Props) {
  const confirm = useConfirm();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [search,setSearch] = useState('');
  const [query,setQuery] = useState<Query & {version:number}>({q:'',history:[],version:0});
  function change(next:Query) { setQuery(prev=>({...next,version:prev.version+1})); }
  async function manage(disconnect:boolean) {
    if (disconnect && !await confirm({title:'¿Desconectar Gmail de AJ?',message:'AJ dejará de consultar tu bandeja. Drive y Calendar seguirán vinculados. Para retirar los permisos de Google, usa el panel de tu cuenta de Google.',confirmLabel:'Desconectar'})) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/gmail',{method:disconnect?'DELETE':'POST',headers:{'X-AJ-User':userId},cache:'no-store'});
      if (!response.ok) { setError((await response.json()).error || 'GMAIL_UNAVAILABLE'); setBusy(false); return; }
      if (disconnect) location.replace('/gmail');
      else location.assign((await response.json()).url);
    } catch { setError('GMAIL_UNAVAILABLE'); setBusy(false); }
  }
  const issue = error || (result && result !== 'connected' ? result : '');
  return <section className="gm">
    <header className="gm-top">
      <GmailBrandIcon aria-hidden="true" width={26} height={26}/>
      <div><h1>Gmail</h1><p>{email}</p></div>
      {connected && <button className="gm-action" disabled={busy} onClick={()=>manage(true)}>Desconectar</button>}
    </header>
    {issue && <p className="gm-notice" role="alert">{problem(issue)}</p>}
    {!connected ? <div className="gm-intro">
      <FiLock size={24}/><h2>Tu bandeja privada en AJ</h2>
      <p>Busca y lee los correos de Recibidos, incluidos los personales. Solo tú podrás verlos desde tu cuenta.</p>
      <p>Google pedirá acceso de lectura a tu buzón. AJ mostrará únicamente Recibidos, sin marcar mensajes como leídos, enviar respuestas ni compartir correos con asistentes.</p>
      <button className="button" disabled={busy} onClick={()=>manage(false)}><GmailBrandIcon aria-hidden="true"/>{busy?'Conectando…':'Conectar Gmail'}</button>
      <a href="/privacidad" target="_blank" rel="noreferrer">Política de privacidad</a>
    </div> : <>
      <div className="gm-toolbar">
        <form role="search" onSubmit={event=>{event.preventDefault();change({q:search.trim(),history:[]});}}>
          <FiSearch/><input value={search} aria-label="Buscar en Recibidos" placeholder="Buscar en Recibidos" maxLength={256} onChange={event=>setSearch(event.target.value)}/>
          {(search || query.q) && <button type="button" aria-label="Limpiar búsqueda" onClick={()=>{setSearch('');change({q:'',history:[]});}}><FiX/></button>}
          <button type="submit">Buscar</button>
        </form>
        <button className="gm-action" aria-label="Actualizar bandeja" title="Actualizar bandeja" onClick={()=>change({q:query.q,history:[]})}><FiRefreshCw/></button>
        <span><FiLock/> Privado · Solo lectura</span>
      </div>
      <MailList key={query.version} email={email} userId={userId} query={query} change={change} connect={()=>manage(false)} busy={busy}/>
    </>}
  </section>;
}
