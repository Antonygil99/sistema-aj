'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { FiArrowDown,FiArrowLeft,FiExternalLink,FiFilePlus,FiMail } from 'react-icons/fi';
import type { quoteWorkspace } from '@/agents/quote-portals-server';
import { MAX_FILE_BYTES } from '@/modules/documentos/file-types';
import { businessLineLabels } from '@/modules/areas/policy';
import { quoteFileLimit } from '@/agents/quote-portals';
import { Select } from './ui/select';

type Data=Awaited<ReturnType<typeof quoteWorkspace>>;
const errors:Record<string,string>={
  CLEO_PROSPECT_ARCHIVED:'Restaura el prospecto antes de guardar otra cotización.',
  CLEO_PORTAL_UNAVAILABLE:'El portal cambió. Prepara una nueva sesión para abrirlo.',
  CLEO_FILE_LIMIT:'Esta sesión ya tiene el máximo de PDF permitidos.',
  FILE_TYPE_INVALID:'Selecciona un PDF válido.',
  FILE_SIZE_INVALID:'El PDF debe pesar como máximo 4 MB.',
};
const date=new Intl.DateTimeFormat('es-MX',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Mexico_City'});

export function CleoQuoteWorkspace({data,userId}:{data:Data;userId:string}) {
  const {prospect,portals,attempts}=data;
  const router=useRouter();
  const [portal,setPortal]=useState(portals[0]?.id??'');
  const [launch,setLaunch]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const pending=useRef<{accountId:string;requestId:string}|null>(null);
  const endpoint='/api/crew/quote-portals/'+encodeURIComponent(prospect.id);
  const portalLaunch=(attemptId:string)=>endpoint+'/launch/'+encodeURIComponent(attemptId);
  const selected=portals.find(item=>item.id===portal);
  const clientId=prospect.convertedClientId??prospect.clientId;

  async function start(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!selected||busy)return;
    if(pending.current?.accountId!==selected.id)pending.current={accountId:selected.id,requestId:crypto.randomUUID()};
    setBusy(true);setError('');setNotice('');
    try{
      const response=await fetch(endpoint,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','X-AJ-User':userId},body:JSON.stringify(pending.current)});
      const value=await response.json();
      if(!response.ok){setError(errors[value.error]??'No se pudo preparar la cotización.');return;}
      setLaunch(value.attemptId);
      pending.current=null;
      router.refresh();
    }catch{setError('No se pudo confirmar la sesión. Puedes reintentar.');}
    finally{setBusy(false);}
  }
  async function attach(event:FormEvent<HTMLFormElement>,attemptId:string){
    event.preventDefault();
    if(busy)return;
    const formElement=event.currentTarget;
    const form=new FormData(formElement);
    const file=form.get('file');
    if(!(file instanceof File)||!file.size||file.size>MAX_FILE_BYTES){setError(errors.FILE_SIZE_INVALID);return;}
    form.set('attemptId',attemptId);
    setBusy(true);setError('');setNotice('');
    try{
      const response=await fetch(endpoint+'/attachments',{method:'POST',cache:'no-store',headers:{'X-AJ-User':userId},body:form});
      const value=await response.json();
      if(!response.ok){setError(errors[value.error]??'No se pudo guardar el PDF. Puedes reintentar.');return;}
      formElement.reset();
      setNotice('PDF guardado en el historial de la cotización.');
      router.refresh();
    }catch{setError('No se pudo confirmar el archivo. Puedes reintentar.');}
    finally{setBusy(false);}
  }
  return <div className="cleo-quote-page">
    <Link className="text-button" href={'/crm/prospectos?open='+encodeURIComponent(prospect.id)}><FiArrowLeft aria-hidden="true"/> Volver al prospecto</Link>
    <header>
      <h1>Cotizaciones con Cleo</h1>
      <p>{prospect.name} · {businessLineLabels[prospect.line]}</p>
      {clientId&&<Link className="text-button" href={'/crm/clientes/'+encodeURIComponent(clientId)}>Expediente del cliente</Link>}
    </header>
    {!prospect.archivedAt&&<section aria-labelledby="cleo-start">
      <h2 id="cleo-start">Preparar cotización</h2>
      {portals.length ? <form className="cleo-quote-form" onSubmit={start}>
        <label className="form-field"><span className="form-label">Portal</span><Select value={portal} disabled={busy} onChange={event=>{setPortal(event.target.value);setLaunch('');}}>
          {portals.map(item=><option key={item.id} value={item.id}>{item.label} · {item.host}</option>)}
        </Select></label>
        <button className="button" disabled={busy||!selected}>{busy?'Un momento…':'Preparar sesión'}</button>
      </form> : <p>Agrega un portal en <Link href="/asistentes">Agentes → Cleo → Accesos</Link>.</p>}
      {launch&&<p className="cleo-quote-next"><a className="button button-soft" href={portalLaunch(launch)} target="_blank" rel="noreferrer">
        Abrir portal para cotizar <FiExternalLink aria-hidden="true"/>
      </a> Inicia sesión en el portal si te lo pide. Cuando descargues la cotización, adjunta el PDF en su sesión.</p>}
    </section>}
    {error&&<p className="form-error" role="alert">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    <section aria-labelledby="cleo-history">
      <h2 id="cleo-history">Historial del prospecto</h2>
      {prospect.fromGmail&&<div className="cleo-quote-source"><FiMail aria-hidden="true"/><span>Solicitud vinculada desde Gmail · {date.format(new Date(prospect.createdAt))}</span>
        {prospect.ownGmail&&<Link href={'/gmail?prospectId='+encodeURIComponent(prospect.id)}>Ver correo de origen</Link>}
      </div>}
      {!attempts.length&&<p>Aún no hay cotizaciones preparadas para este prospecto.</p>}
      <div className="cleo-quote-attempts">
        {attempts.map(attempt=>{
          const available=portals.some(item=>item.id===attempt.accountId&&item.host===attempt.portalHost);
          return <article key={attempt.id} className="cleo-quote-attempt">
            <header><div><h3>{attempt.portalLabel}</h3><p>{attempt.insurerName} · {date.format(new Date(attempt.createdAt))}</p></div>
              <span>{attempt.files.length?attempt.files.length+' PDF':'Pendiente de PDF'}</span>
            </header>
            {attempt.files.length>0&&<ul>{attempt.files.map(file=><li key={file.id}>
              <a href={endpoint+'/files/'+encodeURIComponent(file.id)}><FiArrowDown aria-hidden="true"/> {file.name}</a>
              <time dateTime={new Date(file.createdAt).toISOString()}>{date.format(new Date(file.createdAt))}</time>
            </li>)}</ul>}
            {attempt.own&&!prospect.archivedAt&&<>
              {available&&<a className="text-button" href={portalLaunch(attempt.id)} target="_blank" rel="noreferrer">Abrir portal <FiExternalLink aria-hidden="true"/></a>}
              {attempt.files.length<quoteFileLimit&&<form className="cleo-quote-form" onSubmit={event=>void attach(event,attempt.id)}>
                <label className="form-field"><span className="form-label">Comprobante de cotización PDF</span>
                  <input name="file" type="file" accept=".pdf,application/pdf" required disabled={busy}/>
                </label>
                <button className="button button-soft" disabled={busy}><FiFilePlus aria-hidden="true"/> Adjuntar PDF</button>
              </form>}
            </>}
          </article>;
        })}
      </div>
    </section>
  </div>;
}
