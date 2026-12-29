'use client';
import { useState, useRef, useLayoutEffect } from 'react';
import Link from 'next/link';
import type { DemoResult } from '@/agents/crew';
import { FiArrowUp,FiArrowRight,FiArrowUpRight,FiChevronRight,FiPlus,FiSettings,FiClock,FiFileText,FiLock,FiPaperclip,FiCheck,FiSearch,FiMessageSquare } from 'react-icons/fi';
import { agents,type AgentId } from '@/agents/catalog';
import { pilot,quoteIntake,names,costLabel,limitMicro,reserveMicro,planQuery,queueNames,type CrewState,type CaseDetails,type QueuePage,type QueueKind } from '@/agents/crew';
import { CrewAvatar } from './crew-avatar';
import { CrewGallery,CrewConfig } from './crew-config';
import { DeliveryReview, type Call } from './crew-case';
import { GmailBrandIcon } from './brand-icons';
import { RichEmailEditor } from './rich-email-editor';
import { useToast } from './ui/toast';

const problems:Record<string,string>={
  CREW_PORTAL_CREDENTIALS:'Vuelve a escribir el usuario y la contraseña al cambiar el portal o la aseguradora.',
  CREW_PORTAL_CHANGED:'La conexión cambió. Vuelve a abrir su configuración.',
  CREW_LIMIT:'El saldo de la prueba ya no cubre otro borrador. Puedes seguir consultando tus entregas.',
  CREW_FORBIDDEN:'Revisa los permisos en Ajustes del agente.',
  CREW_INVALID:'Revisa los campos e intenta de nuevo.',
  CREW_CASE:'Esta póliza ya no está disponible a tu nombre.',
  CREW_RECIPIENT:'Comprueba el correo en el expediente y abre de nuevo la póliza.',
  CREW_DOCUMENTS:'Los archivos elegidos cambiaron. Abre de nuevo la póliza.',
  GMAIL_AI_UNAVAILABLE:'OpenAI no pudo preparar el borrador. El administrador puede revisar la conexión y el saldo.',
  GMAIL_RECONNECT:'Vuelve a vincular Gmail desde Integraciones.',
  GMAIL_SEND_PERMISSION:'Autoriza el envío desde Gmail.',
  SESSION_REQUIRED:'Tu sesión cambió. Vuelve a abrir el módulo.',
};
const lineup=Object.keys(names) as AgentId[];
type Turn={question:string;page?:QueuePage;demo?:DemoResult;message?:string};
function DemoPreview({demo}:{demo:DemoResult}){
  const [index,setIndex]=useState(0);
  const [versions,setVersions]=useState(demo.versions);
  const current=versions[index];
  return <article className="crew-sample">
    <div className="crew-between"><b>{current.subject}</b><span className="crew-flag"><FiLock/> Sin envío</span></div>
    <div className="crew-between">
      <p>Ana Ejemplo · ana@example.invalid</p>
      {versions.length>1&&<div className="crew-tabs" role="group" aria-label="Simular la firma del asesor">
        {versions.map((v,i)=><button key={v.broker} type="button" aria-pressed={index===i} onClick={()=>setIndex(i)}>{v.broker}</button>)}
      </div>}
    </div>
    <RichEmailEditor key={index} label={'Borrador de ejemplo · '+current.broker} value={current.text} buttons
      onChange={text=>setVersions(old=>old.map((v,i)=>index===i?{...v,text}:v))}/>
    <div className="crew-demo-files">{demo.files.map(name=><small key={name}><FiPaperclip/> {name}</small>)}</div>
    {!!demo.schedule.length&&<div className="crew-demo-plan">
      <b>Seguimientos si registraras la entrega hoy</b>
      {demo.schedule.map(step=><div key={step.days}><strong>Día {step.days}</strong><span>{step.task}</span><small>{step.date}</small></div>)}
    </div>}
    <div className="crew-between"><small>Simulación sin envíos ni tareas reales.</small>
      {demo.usage&&<small>{demo.usage.input+demo.usage.output} tokens · {costLabel(demo.usage.cost)}</small>}</div>
  </article>;
}
export function CrewWorkspace({initial,userId,email,admin}:{initial:CrewState;userId:string;email:string;admin:boolean}){
  const [state,setState]=useState(initial);
  const [config,open]=useState<AgentId|'gallery'>();
  const [question,setQuestion]=useState('');
  const [turns,setTurns]=useState<Turn[]>([]);
  const [info,setInfo]=useState<CaseDetails>();
  const [busy,setBusy]=useState(''),[error,setError]=useState('');
  const input=useRef<HTMLTextAreaElement>(null), history=useRef<HTMLDivElement>(null);
  const toast=useToast();
  const active=state.profiles[pilot];
  const full=state.budget+reserveMicro>limitMicro;
  const show=(value:Turn)=>setTurns(old=>[...old.slice(-11),value]);
  // Scroll only the conversation. Show long replies from the beginning.
  useLayoutEffect(()=>{
    const log=history.current;
    const last=log?.lastElementChild;
    if(!log||!last)return;
    log.scrollTop+=last.getBoundingClientRect().top-log.getBoundingClientRect().top-12;
  },[turns,info]);
  // The mobile keyboard can shrink the visual viewport without resizing the page.
  useLayoutEffect(()=>{
    const viewport=window.visualViewport;
    const shell=history.current?.closest<HTMLElement>('.workspace');
    if(!viewport||!shell)return;
    const resize=()=>{
      const typing=viewport.scale===1&&window.innerHeight-viewport.height>120;
      if(typing)shell.style.setProperty('--crew-height',viewport.height+'px');
      else shell.style.removeProperty('--crew-height');
      shell.toggleAttribute('data-crew-keyboard',typing);
    };
    resize();
    viewport.addEventListener('resize',resize);
    return ()=>{
      viewport.removeEventListener('resize',resize);
      shell.style.removeProperty('--crew-height');
      shell.removeAttribute('data-crew-keyboard');
    };
  },[]);
  const reset=()=>{setInfo(undefined);setTurns([]);setQuestion('');setError('');};
  const updateBudget=(value:number)=>setState(prev=>({...prev,budget:value}));
  async function request<T,>(url:string,body:object):Promise<T>{
    const response=await fetch(url,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','X-AJ-User':userId},body:JSON.stringify(body)});
    const data=await response.json().catch(()=>null);
    if(!response.ok||!data){
      if(data?.error==='CREW_LIMIT')updateBudget(limitMicro);
      throw new Error(problems[data?.error]??'No se pudo completar la operación. Vuelve a intentarlo.');
    }
    return data;
  }
  const call:Call=body=>request('/api/crew/delivery',body);
  async function configure(body:object){
    const next=await request<CrewState>('/api/crew',body);
    if(JSON.stringify(next.profiles[pilot])!==JSON.stringify(active))reset();
    setState(next);toast({kind:'success',title:'Cambios guardados'});
  }
  async function connect(){
    setBusy('Conectando con Google…');setError('');
    try{const result=await request<{url:string}>('/api/gmail?send=1',{});if(new URL(result.url).origin==='https://accounts.google.com')location.assign(result.url);}
    catch{setError('Abre Gmail en el CRM para renovar la conexión.');}
    finally{setBusy('');}
  }
  async function ask(text:string,kind?:QueueKind|'demo',previous?:QueuePage){
    if(busy||!text.trim())return;
    setInfo(undefined);setError('');setBusy(kind==='demo'?'Preparando un ejemplo con OpenAI…':'Consultando tus pólizas…');
    try{
      if(kind==='demo'){
        const result=await call<DemoResult>({action:'demo'});
        updateBudget(result.budget);show({question:text,demo:result});
      }else{
        const plan=previous??(kind?{kind,query:''}:planQuery(text));
        const page=await call<QueuePage>({action:'queue',kind:plan.kind,query:plan.query.slice(0,100),offset:previous?previous.offset+5:0});
        show({question:text,page});
        if(!kind&&!previous && (page.rows.length===1 || /\bprimer[ao]?\b/i.test(text)) && page.rows[0]) {
          const found=await call<CaseDetails>({action:'case',caseId:page.rows[0].id});
          setInfo(found);
        }
      }
      setQuestion('');
    }catch(e){setError((e as Error).message);}
    finally{setBusy('');}
  }
  async function detail(caseId:string){
    if(busy)return;
    setBusy('Revisando el expediente…');setError('');setInfo(undefined);
    try{
      const found=await call<CaseDetails>({action:'case',caseId});
      setInfo(found);
    }catch(e){setError((e as Error).message);}
    finally{setBusy('');}
  }
  const gallery=config==='gallery';
  const hasTurns=turns.length>0;
  const connectLabel=state.gmail==='connected'?'Gmail conectado':state.gmail==='authorize'?'Autorizar envío':'Conectar Gmail';
  return <div className="crew">
    <aside className="crew-rail">
      <div className="crew-between"><h2>Mi equipo</h2><button type="button" aria-label="Agregar agente" title="Agregar agente" onClick={()=>open('gallery')}><FiPlus/></button></div>
      <div className="crew-roster">
        {lineup.filter(id=>state.profiles[id].added).map(id=>{
          const profile=state.profiles[id];
          return <div key={id} data-active={id===pilot}>
            {id===quoteIntake&&profile.gmail ? <Link href="/gmail" prefetch={false} title="Captura para cotización en Gmail">
              <CrewAvatar profile={profile}/><span>{profile.name}</span><small>Cotizaciones</small>
            </Link> : <button type="button" disabled={id!==pilot} onClick={()=>input.current?.focus()} title={agents.find(a=>a.id===id)?.name}>
              <CrewAvatar profile={profile}/><span>{profile.name}</span><small>{id===pilot?'Entregas':<><FiLock/> En pausa</>}</small>
            </button>}
            <button type="button" aria-label={'Configurar '+profile.name} onClick={()=>open(id)}><FiSettings/></button>
          </div>;
        })}
        <button className="crew-add" type="button" onClick={()=>open('gallery')}><FiPlus/> Explorar agentes</button>
      </div>
      <div className="crew-side-bottom">
        {admin&&<a href="/asistentes?modo=interno" title="Herramientas de administración" aria-label="Herramientas de administración"><span>Herramientas de administración</span> <FiArrowUpRight/></a>}
        {state.gmail==='connected'?<a href="/gmail" aria-label={connectLabel} title={connectLabel}><GmailBrandIcon/><span>{connectLabel}</span><FiCheck/></a>:
          <button disabled={!!busy} onClick={()=>void connect()} aria-label={connectLabel} title={connectLabel}><GmailBrandIcon/><span>{connectLabel}</span><FiArrowUpRight/></button>}
        <div className="crew-spend"><div className="crew-between"><b>Prueba compartida</b><span>US$1</span></div>
          <progress value={state.budget} max={limitMicro} aria-label="Consumo del piloto"/><small>{costLabel(state.budget)} <span>usados o reservados</span></small>
        </div>
      </div>
    </aside>
    <section className="crew-desk">
      <header className="crew-between">
        <div><span className="crew-flag">Modo de prueba</span><span className="crew-micro"><FiLock/> Envío manual</span></div>
        <div><button type="button" onClick={reset} disabled={!!busy||(!hasTurns&&!question&&!error)} aria-label="Nueva conversación" title="Nueva conversación"><FiPlus/><span>Nueva conversación</span></button>
          <button type="button" onClick={()=>open(pilot)} aria-label="Ajustes del agente"><FiSettings/></button></div>
      </header>
      <div className={'crew-stage'+(hasTurns?' is-chat':'')}>
        <div className="crew-log" ref={history} tabIndex={0} role="region" aria-label="Conversación" aria-live="polite">
        {!active.added?<div className="crew-empty"><h1>Arma tu equipo</h1><p>Agrega a tu agente de entregas para comenzar.</p><button className="button" onClick={()=>open(pilot)}><FiPlus/> Agregar a {active.name}</button></div>:<>
        {!hasTurns&&<div className="crew-hero">
          <div><h1>¿Qué entregamos hoy?</h1><p>Busca una póliza o revisa a quién le toca seguimiento.</p></div>
          <div className="crew-friends" aria-hidden="true">{lineup.slice(0,5).map(id=><CrewAvatar key={id} profile={state.profiles[id]} size={74}/>)}</div>
        </div>}
          {turns.map(({question:q,page,demo},index)=><section key={demo?'demo-'+demo.budget:index+'-'+q}>
            <div className="crew-question">{q}</div>
            <div className="crew-speaker"><CrewAvatar profile={active} size={30}/><b>{active.name}</b>{page&&<small>{queueNames[page.kind]}{page.query&&' · '+page.query}</small>}</div>
            {page&&<>{!page.rows.length?<p>{page.query?'No encontré coincidencias en tus pólizas activas. Prueba con el número o un apellido.':'No tienes casos en esta lista.'}</p>:
              <div className="crew-rows">{page.rows.map(row=><div key={row.id}>
                <button type="button" onClick={()=>void detail(row.id)} disabled={!!busy}><span><b>{row.client}</b><small>{row.insurer} · {row.number}</small></span>
                  <small data-late={row.next?.overdue}>{row.next?row.next.days+' días · '+row.next.date:row.delivered?'Entregada':'Por entregar'}</small><FiChevronRight/></button>
                <a href={'/crm/entregas?open='+encodeURIComponent(row.id)} aria-label={'Abrir entrega '+row.number}><FiArrowUpRight/></a>
              </div>)}</div>}
              {page.more&&<button type="button" className="crew-link" disabled={!!busy} onClick={()=>void ask('Ver más',page.kind,page)}>Ver más <FiArrowRight/></button>}
            </>}
            {demo&&<DemoPreview demo={demo}/>}
          </section>)}
          {info&&<DeliveryReview key={info.id} call={call} info={info} state={state} close={()=>setInfo(undefined)} userId={userId} email={email} updateBudget={updateBudget}/>}
        </>}
        </div>
        <div className="crew-dock">
          {error&&<p role="alert">{error}</p>}
          {active.added&&<>
          {(!state.ready||full)&&<p role="alert">{full?problems.CREW_LIMIT:'OpenAI no está disponible. Puedes consultar tus entregas.'}</p>}
          {busy&&<p role="status">{busy}</p>}
          <div className="crew-quick">
            <button type="button" disabled={!!busy||!active.policies} onClick={()=>void ask('Ver entregas pendientes','pending')}><FiFileText/> Por entregar</button>
            <button type="button" disabled={!!busy||!active.policies||!active.followups} onClick={()=>void ask('Revisar seguimientos','followup')}><FiClock/> Seguimientos</button>
            <button type="button" disabled={!!busy||!active.policies} onClick={()=>{setQuestion('Buscar ');input.current?.focus();}}><FiSearch/> <span className="crew-wide">Buscar póliza</span><span className="crew-short">Buscar</span></button>
            <button type="button" disabled={!!busy||!state.ready||full} onClick={()=>void ask('Probar con un caso ficticio','demo')}><FiMessageSquare/> <span className="crew-wide">Probar con ejemplo</span><span className="crew-short">Ejemplo</span></button>
          </div>
          <form className="crew-prompt" onSubmit={e=>{e.preventDefault();void ask(question);}}>
            <button type="button" className="crew-identity" onClick={()=>open(pilot)} aria-label={'Ajustes de '+active.name}><CrewAvatar profile={active} size={26}/><b>{active.name}</b></button>
            <textarea ref={input} aria-label="Consultar entregas" rows={1} maxLength={350} disabled={!!busy||!active.policies} value={question}
              placeholder={active.policies?'Consulta tus pólizas…':'Activa Mis pólizas en los ajustes del agente.'}
              onChange={e=>setQuestion(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void ask(question);}}}/>
            <button type="submit" aria-label="Consultar" className="button" disabled={!question.trim()||!!busy||!active.policies}><span>Consultar</span> <FiArrowUp/></button>
          </form>
          </>}
        </div>
      </div>
    </section>
    {gallery&&<CrewGallery state={state} close={()=>open(undefined)} edit={open}/>}
    {config&&config!=='gallery'&&<CrewConfig id={config} state={state} configure={configure} close={()=>open(undefined)}/>}
  </div>;
}
