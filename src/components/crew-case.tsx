'use client';
import { useState } from 'react';
import { FiArrowUpRight, FiPaperclip, FiCheckCircle, FiMail, FiX } from 'react-icons/fi';
import { limitMicro, pilot, reserveMicro, type CrewState, type PilotMail, type CaseDetails, type ThreadOption } from '@/agents/crew';
import { draftIntents, type DraftIntent } from '@/modules/gmail/reply-options';
import { RichEmailEditor } from './rich-email-editor';
import { ReplyActions } from './gmail-inbox';
import { GmailBrandIcon } from './brand-icons';

export type Call=<T>(action:object)=>Promise<T>;
export function DeliveryReview({info,call,userId,email,state,close,updateBudget}:{
  info:CaseDetails;call:Call;userId:string;email:string;state:CrewState;close:()=>void;updateBudget:(value:number)=>void;
}){
  const p=state.profiles[pilot];
  const covers=info.documents.filter(d=>d.kind==='POLICY_COVER');
  const [intent,setIntent]=useState<DraftIntent>(info.delivered&&p.followups?'followup':'policy');
  const [selected,select]=useState<string[]>(()=>intent==='policy'&&covers.length===1?[covers[0].id]:[]);
  const [recipient,setRecipient]=useState(info.recipients[0]||'');
  const [threads,setThreads]=useState<ThreadOption[]>();
  const [thread,choose]=useState<ThreadOption>();
  const [mail,setMail]=useState<PilotMail>();
  const [sent,setSent]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const canSend=p.gmail&&state.gmail==='connected';
  const ready=intent==='followup'||info.documents.some(d=>selected.includes(d.id)&&d.kind===(intent==='policy'?'POLICY_COVER':'PAYMENT_RECEIPT'));
  async function act(action:'draft'|'threads'){
    setBusy(true);setError('');
    try{
      if(action==='threads'){
        const data=await call<{threads:ThreadOption[]}>({action,caseId:info.id,recipient});
        setThreads(data.threads);
      }else{
        const data=await call<Pick<PilotMail,'text'|'documents'|'subject'>&{budget:number}>({action,caseId:info.id,recipient,intent,selected});
        updateBudget(data.budget);
        setMail({...data,recipient,thread,intent,selected,caseId:info.id});
      }
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  return <article className="crew-review">
    <div className="crew-between"><span><strong>{info.client}</strong><small>{info.insurer} · {info.number}</small></span>
      <button type="button" aria-label="Cerrar ficha" disabled={busy} onClick={close}><FiX/></button></div>
    {sent?<div role="status"><FiCheckCircle/> Gmail aceptó el correo. Registra la fecha de entrega cuando corresponda para programar los seguimientos a 7, 30 y 90 días.
      <a className="crew-link" href={'/crm/entregas?open='+encodeURIComponent(info.id)}>Abrir entrega y seguimientos <FiArrowUpRight/></a>
    </div>:<>
    <div className="crew-tabs">{(Object.keys(draftIntents) as DraftIntent[]).map(kind=>
      <button type="button" key={kind} aria-pressed={intent===kind} disabled={busy||(kind==='followup'?!p.followups:!p.documents)}
        onClick={()=>{if(intent===kind)return;setIntent(kind);setError('');select(kind==='policy'&&covers.length===1?[covers[0].id]:[]);}}>{draftIntents[kind]}</button>)}</div>
    {info.next&&<p>Próximo seguimiento de {info.next.days} días · {info.next.date}</p>}
    {p.followups&&<a className="crew-link" href={'/crm/entregas?open='+encodeURIComponent(info.id)}>
      {info.delivered?'Ver seguimientos de 7, 30 y 90 días':'Registrar entrega y programar seguimientos'} <FiArrowUpRight/></a>}
    {!info.recipients.length?<p className="crew-note">Falta un correo del cliente o contacto. <a className="crew-link" href={'/crm/clientes/'+encodeURIComponent(info.clientId)}>Abrir expediente <FiArrowUpRight/></a></p>:
      <label>Para<select disabled={busy} value={recipient} onChange={e=>{setRecipient(e.target.value);setThreads(undefined);choose(undefined);}}>{info.recipients.map(address=><option key={address}>{address}</option>)}</select></label>}
    {recipient&&canSend&&<div className="crew-thread">
      {threads?.length?<label>Conversación<select value={thread?.id||''} disabled={busy} onChange={e=>choose(threads.find(t=>t.id===e.target.value))}>
        <option value="">Correo nuevo</option>{threads.map(t=><option key={t.id} value={t.id}>{new Date(t.date).toLocaleDateString('es-MX')} · {t.subject}</option>)}
      </select></label>:<><span>Correo nuevo</span>{threads?<small>Sin hilos recientes en Recibidos.</small>:
        <button type="button" className="crew-link" disabled={busy} onClick={()=>void act('threads')}><FiMail/> Buscar hilos en Gmail</button>}</>}
    </div>}
    {p.documents&&info.documents.length>0&&<fieldset><legend>Archivos revisados</legend>
      {info.documents.map(d=><label key={d.id}><input type="checkbox" checked={selected.includes(d.id)} disabled={busy||(!selected.includes(d.id)&&selected.length>=10)}
        onChange={e=>select(e.target.checked?[...selected,d.id]:selected.filter(id=>id!==d.id))}/><span>{d.name}<small>{d.kind==='POLICY_COVER'?'Carátula':'Recibo'}</small></span></label>)}
    </fieldset>}
    {!ready&&<p className="crew-note">{!p.documents?'Activa Documentos en Accesos.':intent==='policy'?'Selecciona una carátula revisada para entregar la póliza.':'Selecciona un recibo revisado.'}
      {p.documents&&<a className="crew-link" href={'/crm/documentos?clientId='+encodeURIComponent(info.clientId)}>Revisar archivos <FiArrowUpRight/></a>}</p>}
    {!canSend&&<p className="crew-note">{p.gmail?'Vincula tu Gmail para enviar. Puedes preparar una vista previa.':'Gmail desactivado en Accesos. Solo vista previa.'}</p>}
    {error&&<p role="alert">{error}</p>}
    <button type="button" disabled={busy||!recipient||!ready||!state.ready||state.budget+reserveMicro>limitMicro}
      className="button" onClick={()=>void act('draft')}><GmailBrandIcon/>{busy?'Preparando…':'Preparar borrador'}</button>
    {mail&&canSend&&<ReplyActions pilotMail={mail} userId={userId} email={email} canSend busy={false}
      letter={{id:thread?.id??'new',threadId:null,subject:thread?.subject??mail.subject,replyTo:recipient}} enableSend={()=>setError('Abre Gmail y vuelve a autorizar la conexión.')}
      onExit={ok=>{setMail(undefined);setSent(ok);}}/>}
    {mail&&!canSend&&<div className="crew-sample"><RichEmailEditor label="Vista previa" value={mail.text} buttons onChange={text=>setMail({...mail,text})}/>
      {mail.documents.filter(d=>mail.selected.includes(d.id)).map(d=><small key={d.id}><FiPaperclip/> {d.name}</small>)}</div>}
    </>}
  </article>;
}
