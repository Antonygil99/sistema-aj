'use client';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { FiArrowLeft, FiChevronLeft, FiChevronRight, FiExternalLink, FiInbox, FiLock, FiRefreshCw, FiSearch, FiSend, FiX, FiFile, FiImage, FiPaperclip, FiCpu } from 'react-icons/fi';
import type { PilotMail, Profile } from '@/agents/crew';
import type { InboxPage, Letter } from '@/modules/gmail/google';
import { useConfirm } from './ui/confirm';
import { Modal } from './ui/modal';
import { GmailBrandIcon } from './brand-icons';
import { RichEmailEditor } from './rich-email-editor';
import { QuoteIntakePanel } from './quote-intake-panel';
import { inlineImageIds,inlineImageToken,removeInlineImage,safeEmailLink } from '@/modules/email/rich-text';
import { attachmentSummary,draftIntents,localAttachmentBytes,maxReplyFiles,replyFileTypes,type DraftIntent,type ReplyDocument } from '@/modules/gmail/reply-options';

type Props = { userId:string; email:string; connected:boolean; canSend:boolean; quoteAgent?:Profile; sourceId?:string;sourceUnavailable?:boolean;result?:string };
const errors: Record<string,string> = {
  denied:'No se completó la autorización. Vuelve a intentarlo con tu cuenta del CRM.',
  reconnect:'La solicitud venció. Inicia otra conexión desde aquí.',
  GMAIL_DISABLED:'El administrador debe habilitar Gmail API en el proyecto de Google Cloud.',
  GMAIL_MISMATCH:'Elige la misma cuenta de Google que usas para iniciar sesión en AJ.',
  GMAIL_RECONNECT:'Vuelve a conectar tu cuenta y acepta el permiso de lectura de Gmail.',
  GMAIL_DISCONNECTED:'Esta cuenta se desconectó de AJ.',
  GMAIL_SEND_PERMISSION:'Autoriza el permiso de envío en Google para responder desde esta cuenta.',
  GMAIL_SEND_REJECTED:'Gmail rechazó la respuesta. Revisa el hilo o abre el original en Gmail.',
  GMAIL_REPLY_INPUT:'Escribe una respuesta de hasta 10,000 caracteres.',
  GMAIL_REPLY_UNAVAILABLE:'Este mensaje no admite una respuesta directa en AJ. Puedes abrirlo en Gmail.',
  GMAIL_SEND_UNKNOWN:'No pudimos confirmar el envío. Revisa Enviados en Gmail antes de volver a responder.',
  GMAIL_FILE_COUNT:'Puedes incluir hasta diez archivos en la respuesta.',
  GMAIL_FILES_INVALID:'Selecciona archivos PDF, JPG, PNG o WebP válidos.',
  GMAIL_FILES_TOO_LARGE:'Se permiten 3 MB de archivos locales y 15 MB en total al incluir documentos del expediente.',
  GMAIL_DOCUMENT_CONFIRM:'Confirma que los archivos corresponden al destinatario.',
  GMAIL_DOCUMENT_NOT_ALLOWED:'Los documentos deben estar revisados, asignados a tu cuenta y vinculados al destinatario.',
  GMAIL_DOCUMENT_UNAVAILABLE:'No pudimos abrir uno de los documentos. Revisa el archivo en el expediente.',
  GMAIL_LINK_INVALID:'Usa una dirección HTTPS válida para el botón del borrador.',
  CREW_FORBIDDEN:'Revisa los permisos de tu agente antes de enviar.',
  CREW_DOCUMENTS:'Los archivos aprobados cambiaron. Vuelve a preparar la entrega.',
  CREW_RECIPIENT:'El destinatario del hilo no coincide con el contacto. Elige otro hilo.',
  CREW_CASE:'Esta póliza ya no está disponible. Actualiza la lista.',
  CREW_LIMIT:'Se alcanzó el límite de US$1 de la prueba. Puedes seguir escribiendo manualmente.',
  GMAIL_AI_UNAVAILABLE:'No pudimos preparar el borrador con OpenAI. Puedes seguir escribiendo y adjuntando archivos.',
  GMAIL_QUERY:'No pudimos consultar esa página. Vuelve a buscar desde el inicio.',
  GMAIL_LIMIT:'Google ha limitado las consultas. Inténtalo de nuevo en unos minutos.',
  NOT_IN_INBOX:'Este mensaje ya no está en Recibidos. Actualiza la bandeja.',
  GMAIL_ORIGIN_UNAVAILABLE:'El correo original solo está disponible para la cuenta que lo vinculó.',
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

type LocalFile = {id:string;file:File;inline:boolean;preview?:string};
type ReplyContext = {documents:ReplyDocument[];canDraft:boolean};

export function ReplyActions({letter,email,userId,canSend,enableSend,busy,pilotMail,onExit}:{
  pilotMail?:PilotMail;onExit?:(sent:boolean)=>void;
  letter:Pick<Letter,'id'|'subject'|'replyTo'|'threadId'>; email:string; userId:string; canSend:boolean; enableSend:()=>void; busy:boolean;
}) {
  const [open,setOpen] = useState(Boolean(pilotMail));
  const [draft,setDraft] = useState(pilotMail?.text??'');
  const [inFlight,setInFlight] = useState(false);
  const [error,setError] = useState('');
  const [files,setFiles] = useState<LocalFile[]>([]);
  const [documentIds,setDocumentIds] = useState<string[]>(pilotMail?.selected??[]);
  const [verified,setVerified] = useState(false);
  const [panel,setPanel] = useState<'documents'|'draft'|null>(null);
  const [context,setContext] = useState<ReplyContext|undefined>(pilotMail?{documents:pilotMail.documents,canDraft:false}:undefined);
  const [panelLoading,setPanelLoading] = useState(false);
  const [panelError,setPanelError] = useState('');
  const [intent,setIntent] = useState<DraftIntent>('followup');
  const [draftUrl,setDraftUrl] = useState('');
  const [sent,setSent] = useState<'sent'|'thread_unconfirmed'>();
  const running = useRef(false);
  const attachmentInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const previews = useRef(new Set<string>());
  useEffect(()=>{
    const urls = previews.current;
    return ()=>{for(const url of urls)URL.revokeObjectURL(url);urls.clear();};
  },[]);
  const images = useMemo(()=>Object.fromEntries(files.flatMap(file=>file.preview?[[file.id,file.preview]]:[])),[files]);
  const requestId = useRef<string | null>(null);
  const original = 'https://mail.google.com/mail/?authuser='+encodeURIComponent(email)+'#all/'+(letter.threadId ?? letter.id);
  const sentMailbox = 'https://mail.google.com/mail/?authuser='+encodeURIComponent(email)+'#sent';
  const uncertain = error === 'GMAIL_SEND_UNKNOWN';
  const selectedDocuments = context?.documents.filter(document=>documentIds.includes(document.id)) ?? [];
  const mustVerify=Boolean(documentIds.length||pilotMail);
  const missingRequired=pilotMail&&pilotMail.intent!=='followup'&&!selectedDocuments.some(doc=>doc.kind===(pilotMail.intent==='policy'?'POLICY_COVER':'PAYMENT_RECEIPT'));
  const locked = inFlight || uncertain || Boolean(sent);
  const tooLong = draft.length > 10000;
  function changed() {
    requestId.current = null;
    if(pilotMail)setVerified(false);
    setError('');
  }
  function selectFiles(event:ChangeEvent<HTMLInputElement>,inline:boolean) {
    const chosen = Array.from(event.target.files??[]);
    event.target.value='';
    if (!chosen.length) return;
    if (files.length+documentIds.length+chosen.length>maxReplyFiles) {
      setError('GMAIL_FILE_COUNT');return;
    }
    if (chosen.some(file=>!replyFileTypes.some(type=>type===file.type) || (inline&&!file.type.startsWith('image/')))) {
      setError('GMAIL_FILES_INVALID');return;
    }
    if (files.reduce((total,file)=>total+file.file.size,0)+chosen.reduce((total,file)=>total+file.size,0)>localAttachmentBytes) {
      setError('GMAIL_FILES_TOO_LARGE');return;
    }
    const added = chosen.map(file=>{
      const preview = inline?URL.createObjectURL(file):undefined;
      if(preview)previews.current.add(preview);
      return {id:crypto.randomUUID(),file,inline,preview};
    });
    setFiles(current=>[...current,...added]);
    if(inline)setDraft(current=>[current.trimEnd(),...added.map(file=>inlineImageToken(file.id,file.file.name||'Imagen'))].filter(Boolean).join('\n\n'));
    changed();
  }
  function removeFile(file:LocalFile) {
    setFiles(current=>current.filter(item=>item.id!==file.id));
    if (file.preview) {URL.revokeObjectURL(file.preview);previews.current.delete(file.preview);}
    if (file.inline) setDraft(current=>removeInlineImage(current,file.id));
    changed();
  }
  function chooseDocument(document:ReplyDocument) {
    const remove=documentIds.includes(document.id);
    if (!remove&&files.length+documentIds.length>=maxReplyFiles) {setError('GMAIL_FILE_COUNT');return;}
    const next=remove?documentIds.filter(id=>id!==document.id):[...documentIds,document.id];
    setDocumentIds(next);
    if(pilotMail&&selectedDocuments.length){
      const summary=attachmentSummary(pilotMail.documents.filter(doc=>next.includes(doc.id)));
      setDraft(current=>current.replace(attachmentSummary(selectedDocuments),summary));
    }
    setVerified(false);
    changed();
  }
  async function loadPanel(next:'documents'|'draft') {
    setPanel(panel===next?null:next);
    if(context || panelLoading)return;
    setPanelLoading(true);setPanelError('');
    try{
      const response = await fetch('/api/gmail/reply/context',{method:'POST',headers:{'Content-Type':'application/json','X-AJ-User':userId},cache:'no-store',body:JSON.stringify({id:letter.id})});
      const data = await response.json();
      if(!response.ok){setPanelError(data.error);return;}
      setContext(data);
    } catch {setPanelError('GMAIL_UNAVAILABLE');}
    finally {setPanelLoading(false);}
  }
  async function prepareDraft() {
    if (panelLoading) return;
    const buttonLink = draftUrl.trim() ? safeEmailLink(draftUrl.trim()) : null;
    if (draftUrl.trim() && !buttonLink) {setPanelError('GMAIL_LINK_INVALID');return;}
    setPanelLoading(true);setPanelError('');
    try {
      const response = await fetch('/api/gmail/reply/context',{method:'POST',headers:{'Content-Type':'application/json','X-AJ-User':userId},cache:'no-store',body:JSON.stringify({id:letter.id,draft:intent,selected:documentIds})});
      const data = await response.json();
      if(!response.ok){setPanelError(data.error);return;}
      if(files.length+data.documentIds.length>maxReplyFiles){setPanelError('GMAIL_FILE_COUNT');return;}
      setDraft(current=>[current.trimEnd(),data.text,buttonLink?'[!Ver información]('+buttonLink+')':''].filter(Boolean).join('\n\n'));
      setDocumentIds(data.documentIds);
      if (Array.isArray(data.documents))setContext({documents:data.documents,canDraft:true});
      setVerified(false);
      changed();
      setPanel(null);
    } catch {setPanelError('GMAIL_AI_UNAVAILABLE');}
    finally {setPanelLoading(false);}
  }
  async function send() {
    if (missingRequired || !draft.trim() || tooLong || running.current || uncertain || (mustVerify&&!verified)) return;
    const id = requestId.current ?? crypto.randomUUID();
    requestId.current = id;
    running.current = true;
    setInFlight(true);
    setError('');
    try {
      const usedImages = inlineImageIds(draft);
      const included = files.filter(file=>!file.inline||usedImages.has(file.id));
      const form = new FormData();
      form.set('payload',JSON.stringify({id:letter.id,text:draft,rich:true,requestId:id,documentIds,
        ...(pilotMail?{delivery:{caseId:pilotMail.caseId,recipient:pilotMail.recipient,intent:pilotMail.intent,newMessage:!pilotMail.thread,confirmed:verified}}:{}),
        ...(verified?{verifiedDocuments:true}:{}),files:included.map(file=>({id:file.id,inline:file.inline}))}));
      included.forEach(file=>form.append('attachment',file.file));
      const response = await fetch('/api/gmail/reply',{
        method:'POST',cache:'no-store',headers:{'X-AJ-User':userId},body:form,
      });
      const data = await response.json().catch(()=>null);
      if (response.ok && (data?.result === 'sent' || data?.result === 'thread_unconfirmed')) {
        setSent(data.result);
        onExit?.(true);
        setOpen(false);
        setDraft('');
        for(const url of previews.current)URL.revokeObjectURL(url);
        previews.current.clear();
        setFiles([]);setDocumentIds([]);setVerified(false);
        requestId.current = null;
      } else {
        const code = data?.error;
        setError(typeof code === 'string' && code !== 'GMAIL_UNAVAILABLE' ? code : 'GMAIL_SEND_UNKNOWN');
      }
    } catch { setError('GMAIL_SEND_UNKNOWN'); }
    finally { running.current = false; setInFlight(false); }
  }
  return <>
    {!pilotMail&&<><div className="gm-reader-actions">
      {letter.replyTo && !sent && (
        canSend ? <button type="button" className="button" onClick={()=>setOpen(true)}><FiSend aria-hidden="true"/>{uncertain?'Ver estado del envío':draft?'Continuar respuesta':'Responder'}</button> :
        <button type="button" className="button" onClick={enableSend} disabled={busy}><FiSend aria-hidden="true"/>Autorizar para responder</button>
      )}
      <a className="gm-action" href={original} target="_blank" rel="noreferrer">Abrir original en Gmail <FiExternalLink aria-hidden="true"/></a>
    </div>
    {!letter.replyTo && <p>Para responder a este mensaje, ábrelo en Gmail.</p>}
    {sent && <p className="gm-reply-status" role="status">{sent === 'sent' ? 'Respuesta enviada en este hilo.' : 'Gmail aceptó el envío. Revisa en Enviados cómo quedó agrupada la respuesta.'} <a href={sentMailbox} target="_blank" rel="noreferrer">Ver Enviados</a></p>}
    </>}
    <Modal open={open} busy={inFlight} onClose={()=>{setOpen(false);onExit?.(false);}} title={pilotMail?'Revisar correo de Gmail':'Responder con Gmail'} description={letter.subject} className="gm-compose" size="lg"
      footer={<>
        <button type="button" className="text-button" onClick={()=>{setOpen(false);onExit?.(false);}} disabled={inFlight}>Cerrar</button>
        <button type="submit" form="gmail-reply-form" className="button" disabled={missingRequired || locked || panelLoading || !draft.trim() || tooLong || (mustVerify&&!verified)}>
          <FiSend aria-hidden="true"/>{inFlight?'Enviando…':pilotMail?'Enviar con Gmail':'Enviar respuesta'}
        </button>
      </>}>
      <dl className="gm-reply-addresses">
        <div><dt>De</dt><dd>{email}</dd></div>
        <div><dt>Para</dt><dd>{letter.replyTo}</dd></div>
      </dl>
      <form id="gmail-reply-form" onSubmit={event=>{event.preventDefault();void send();}}>
        <RichEmailEditor label="Tu respuesta" value={draft} buttons images={images} autoFocus disabled={locked||panelLoading}
          onChange={value=>{setDraft(value);changed();}}/>
        {tooLong&&<p className="gm-reply-error" role="alert">La respuesta supera los 10,000 caracteres.</p>}
        {!pilotMail&&<div className="gm-compose-tools">
          <input hidden type="file" multiple ref={attachmentInput} accept={replyFileTypes.join(',')} onChange={event=>selectFiles(event,false)}/>
          <input hidden type="file" multiple ref={imageInput} accept="image/jpeg,image/png,image/webp" onChange={event=>selectFiles(event,true)}/>
          <button type="button" className="text-button" disabled={locked||panelLoading} onClick={()=>attachmentInput.current?.click()}><FiPaperclip aria-hidden="true"/>Adjuntar</button>
          <button type="button" className="text-button" disabled={locked||panelLoading} onClick={()=>imageInput.current?.click()}><FiImage aria-hidden="true"/>Insertar imagen</button>
          <button type="button" className="text-button" aria-expanded={panel==='documents'} disabled={locked||panelLoading} onClick={()=>void loadPanel('documents')}><FiFile aria-hidden="true"/>Del expediente</button>
          <button type="button" className="text-button" aria-expanded={panel==='draft'} disabled={locked||panelLoading} onClick={()=>void loadPanel('draft')}><FiCpu aria-hidden="true"/>Preparar borrador</button>
        </div>}
        {panel&&<div className="gm-compose-panel">
          {panelLoading&&<p role="status">{panel==='draft'&&context?'Preparando borrador…':'Consultando el expediente…'}</p>}
          {panelError&&<p role="alert" className="gm-reply-error">{problem(panelError)}</p>}
          {context&&panel==='documents'&&<>
            <h3>Documentos aprobados para este destinatario</h3>
            {context.documents.length ? <ul className="gm-doc-options">{context.documents.map(document=>
              <li key={document.id}><label><input type="checkbox" checked={documentIds.includes(document.id)}
                disabled={locked||panelLoading||Boolean(selectedDocuments.length&&selectedDocuments[0]?.clientId!==document.clientId)}
                onChange={()=>chooseDocument(document)}/>
                <span><strong>{document.name}</strong><small>{document.clientName} · Póliza {document.policyNumber}</small></span>
              </label></li>)}</ul> : <p>Los archivos revisados aparecerán aquí si el correo del destinatario está registrado en el expediente y la póliza está a tu cargo.</p>}
          </>}
          {context&&panel==='draft'&&<>
            <h3>Borrador con OpenAI</h3>
            {context.canDraft ? <>
              <div className="gm-intents" role="group" aria-label="Tipo de respuesta">
                {Object.entries(draftIntents).map(([value,label])=><button key={value} type="button" aria-pressed={intent===value}
                  disabled={locked||panelLoading} onClick={()=>setIntent(value as DraftIntent)}>{label}</button>)}
              </div>
              <label className="form-field gm-draft-url">Enlace para un botón (opcional)
                <input type="text" inputMode="url" placeholder="https://" maxLength={2048} disabled={locked||panelLoading}
                  value={draftUrl} onChange={event=>setDraftUrl(event.target.value)}/>
              </label>
              <p>El asistente puede sugerir archivos revisados. Revisa el texto y los adjuntos antes de enviar.</p>
              <button type="button" className="button button-soft" disabled={locked||panelLoading} onClick={()=>void prepareDraft()}>Añadir borrador</button>
            </> : <p>OpenAI debe estar configurado en AJ para preparar borradores.</p>}
          </>}
        </div>}
        {!!(files.length||selectedDocuments.length)&&<ul className="gm-attachments" aria-label="Archivos de la respuesta">
          {files.map(file=><li key={file.id}><span>{file.inline?'Imagen · ':'Archivo · '}{file.file.name}</span><button type="button" disabled={locked} aria-label={'Quitar '+file.file.name} onClick={()=>removeFile(file)}><FiX aria-hidden="true"/></button></li>)}
          {selectedDocuments.map(document=><li key={document.id}><span>Expediente · {document.name}</span><button type="button" disabled={locked} aria-label={'Quitar '+document.name} onClick={()=>chooseDocument(document)}><FiX aria-hidden="true"/></button></li>)}
        </ul>}
        {missingRequired&&<p role="alert" className="gm-reply-error">Selecciona el documento requerido en el expediente.</p>}
        {pilotMail&&!!context?.documents.length&&<button type="button" className="text-button" onClick={()=>setPanel(panel?null: 'documents')} disabled={locked}><FiPaperclip/> Ajustar documentos</button>}
        {mustVerify&&<label className="gm-verify-documents"><input type="checkbox" checked={verified} disabled={locked||panelLoading}
          onChange={event=>{changed();setVerified(event.target.checked);}}/>{pilotMail?'Revisé el destinatario, el texto y los adjuntos. Quiero enviar este correo real.':'Confirmo que los documentos corresponden al destinatario.'}</label>}
      </form>
      {error && <p className="gm-reply-error" role="alert">{problem(error)} {uncertain && <a href={sentMailbox} target="_blank" rel="noreferrer">Ver Enviados</a>}</p>}
      {error === 'GMAIL_SEND_PERMISSION' && <button type="button" className="text-button" disabled={busy} onClick={enableSend}>Volver a autorizar Gmail</button>}
    </Modal>
  </>;
}

function Reader({id,userId,email,back,canSend,enableSend,busy,quoteAgent,linkedOrigin=false}:{
  id:string; userId:string; email:string; back:()=>void; canSend:boolean; enableSend:()=>void; busy:boolean; quoteAgent?:Profile;linkedOrigin?:boolean;
}) {
  const {data,error} = useMail<Letter>(userId,JSON.stringify(linkedOrigin?{prospectOrigin:id}:{id}));
  return <article className="gm-reader" aria-label="Mensaje">
    <button className="gm-action" onClick={back}><FiArrowLeft/> Volver a Recibidos</button>
    {error ? <p role="alert">{problem(error)}</p> : !data ? <p role="status">Abriendo mensaje…</p> : <>
      <h2>{data.subject}</h2>
      <p className="gm-from">{data.from}</p>
      <p>{new Date(data.date).toLocaleString('es-MX',{dateStyle:'long',timeStyle:'short'})}</p>
      {quoteAgent && !linkedOrigin && <QuoteIntakePanel letter={data} profile={quoteAgent} userId={userId}/>}
      <div className="gm-text" dir="auto">{data.text || 'Este mensaje no tiene texto disponible. Puedes ver el formato original en Gmail.'}</div>
      {data.truncated && <p>Vista parcial. Abre Gmail para ver el resto.</p>}
      {!!data.attachments.length && <><h3>Adjuntos en Gmail</h3><ul>{data.attachments.map((name,i)=><li key={i}>{name}</li>)}</ul></>}
      {!linkedOrigin&&<ReplyActions letter={data} userId={userId} email={email} canSend={canSend} enableSend={enableSend} busy={busy}/>}
    </>}
  </article>;
}

function MailList({email,userId,query,change,connect,busy,canSend,enableSend,quoteAgent}:Pick<Props,'email'|'userId'|'canSend'|'quoteAgent'> & {query:Query;change:(q:Query)=>void;connect:()=>void;busy:boolean;enableSend:()=>void}) {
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
    {id ? <Reader key={id} id={id} userId={userId} email={email} canSend={canSend} enableSend={enableSend} busy={busy} quoteAgent={quoteAgent} back={()=>select('')}/> :
     <div className="gm-empty"><FiInbox size={30}/><h2>Selecciona un correo</h2><p>Leerlo aquí conserva su estado en Gmail.</p></div>}
  </div>;
}

export function GmailInbox({userId,email,connected,canSend,result,quoteAgent,sourceId,sourceUnavailable}:Props) {
  const confirm = useConfirm();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [search,setSearch] = useState('');
  const [query,setQuery] = useState<Query & {version:number}>({q:'',history:[],version:0});
  const [origin,setOrigin] = useState(sourceId);
  function change(next:Query) { setQuery(prev=>({...next,version:prev.version+1})); }
  async function manage(disconnect:boolean, enableSend = false) {
    if (disconnect && !await confirm({title:'¿Desconectar Gmail de AJ?',message:'AJ dejará de consultar tu bandeja. Drive y Calendar seguirán vinculados. Para retirar los permisos de Google, usa el panel de tu cuenta de Google.',confirmLabel:'Desconectar'})) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(enableSend ? '/api/gmail?send=1' : '/api/gmail',{method:disconnect?'DELETE':'POST',headers:{'X-AJ-User':userId},cache:'no-store'});
      if (!response.ok) { setError((await response.json()).error || 'GMAIL_UNAVAILABLE'); setBusy(false); return; }
      if (disconnect) location.replace('/gmail');
      else location.assign((await response.json()).url);
    } catch { setError('GMAIL_UNAVAILABLE'); setBusy(false); }
  }
  const issue = error || (result && !['connected','send_connected'].includes(result) ? result : '');
  return <section className="gm">
    <header className="gm-top">
      <GmailBrandIcon aria-hidden="true" width={26} height={26}/>
      <div><h1>Gmail</h1><p>{email}</p></div>
      {connected && <button className="gm-action" disabled={busy} onClick={()=>manage(true)}>Desconectar</button>}
    </header>
    {result === 'send_connected' && !error && <p className="gm-reply-status" role="status">Ya puedes responder desde tu cuenta de Gmail.</p>}
    {issue && <p className="gm-notice" role="alert">{problem(issue)}</p>}
    {sourceUnavailable&&<p className="gm-notice" role="status">El correo original solo se puede abrir desde la cuenta que lo vinculó al prospecto.</p>}
    {!connected ? <div className="gm-intro">
      <FiLock size={24}/><h2>Tu bandeja privada en AJ</h2>
      <p>Busca y lee los correos de Recibidos, incluidos los personales. Solo tú podrás verlos desde tu cuenta.</p>
      <p>Google pedirá acceso de lectura a tu buzón. AJ muestra Recibidos y conserva su estado de lectura. Puedes autorizar el envío por separado cuando quieras responder.</p>
      <button className="button" disabled={busy} onClick={()=>manage(false)}><GmailBrandIcon aria-hidden="true"/>{busy?'Conectando…':'Conectar Gmail'}</button>
      <a href="/privacidad" target="_blank" rel="noreferrer">Política de privacidad</a>
    </div> : origin ? <div className="gm-origin">
      <Reader key={origin} id={origin} userId={userId} email={email} canSend={canSend} enableSend={()=>manage(false,true)}
        busy={busy} linkedOrigin back={()=>setOrigin(undefined)}/>
    </div> : <>
      <div className="gm-toolbar">
        <form role="search" onSubmit={event=>{event.preventDefault();change({q:search.trim(),history:[]});}}>
          <FiSearch/><input value={search} aria-label="Buscar en Recibidos" placeholder="Buscar en Recibidos" maxLength={256} onChange={event=>setSearch(event.target.value)}/>
          {(search || query.q) && <button type="button" aria-label="Limpiar búsqueda" onClick={()=>{setSearch('');change({q:'',history:[]});}}><FiX/></button>}
          <button type="submit">Buscar</button>
        </form>
        <button className="gm-action" aria-label="Actualizar bandeja" title="Actualizar bandeja" onClick={()=>change({q:query.q,history:[]})}><FiRefreshCw/></button>
        <span><FiLock/> Privado · {canSend?'Respuestas manuales':'Solo lectura'}</span>
      </div>
      <MailList key={query.version} email={email} userId={userId} query={query} change={change} connect={()=>manage(false)} enableSend={()=>manage(false,true)} canSend={canSend} busy={busy} quoteAgent={quoteAgent}/>
    </>}
  </section>;
}
