'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Add, ArrowLeft, ArrowRight, Refresh2 } from './icons';
import { GoogleCalendarBrandIcon } from './brand-icons';
import { Modal } from './ui/modal';
import { ApiError, apiFetch, messageFor } from './ui/client-api';
import { boardRange, byDay, dateAt, kinds, monday, shift, shiftMonth, type GoogleOverlay, type Schedule, type ScheduleItem } from '@/modules/calendar/board';

const colors=['#e56b9b','#669df5','#23b494','#e79b36','#a889ee','#55bbcc'];
const dayTitle=new Intl.DateTimeFormat('es-MX',{timeZone:'UTC',weekday:'long',day:'numeric',month:'long'});
const monthTitle=new Intl.DateTimeFormat('es-MX',{timeZone:'UTC',year:'numeric',month:'long'});
const shortKind={renewal:'Renovación',payment:'Pago',meeting:'Reunión',activity:'Actividad',google:'Google'};
const views={month:'Mes',week:'Semana',list:'Lista'};
type View=keyof typeof views;
type Props={today:string; team:boolean; connected:boolean; busy:boolean; revision:number; create:(day:string)=>void; connect:(shared:boolean)=>void};

function useSchedule<T>(url:string|null, revision:number){
  const [result,setResult]=useState<{url:string;revision:number;data?:T;error?:string;code?:string}>();
  useEffect(()=>{
    if(!url)return;
    const controller=new AbortController();
    apiFetch<{data:T}>(url,{signal:controller.signal}).then(({data})=>{
      if(!controller.signal.aborted)setResult({url,revision,data});
    }).catch(error=>{
      if(!controller.signal.aborted)setResult({url,revision,code:error instanceof ApiError?error.code:undefined,error:error instanceof Error?error.message:'Intenta de nuevo.'});
    });
    return ()=>controller.abort();
  },[url,revision]);
  return result?.url===url&&result?.revision===revision?result:undefined;
}

export function CalendarBoard({today,team,connected,busy,revision,create,connect}:Props){
  const [selected,setSelected]=useState(today);
  const [dayOpen,setDayOpen]=useState(false);
  const [filters,setFilters]=useState(false);
  const [view,setView]=useState<View>('month');
  const [hidden,setHidden]=useState<string[]>([]);
  const [refresh,setRefresh]=useState(0);
  const month=selected.slice(0,7), range=boardRange(month);
  const endpoint='/api/calendar/board?month='+month;
  const showGoogle=connected&&!hidden.includes('google');
  const work=useSchedule<Schedule>(endpoint,revision+refresh);
  const external=useSchedule<GoogleOverlay>(showGoogle?endpoint+'&source=google':null,revision+refresh);
  const googleCode=external?.data?.ownError??external?.code;
  const googleError=external?.error??(googleCode?messageFor(googleCode):undefined);
  const authorize=googleCode==='CALENDAR_PERMISSION'||googleCode==='CALENDAR_RECONNECT'||googleCode==='CALENDAR_NOT_CONNECTED';
  const people=work?.data?.people;
  const first=view==='week'?monday(selected):view==='list'?month+'-01':range.first;
  const until=view==='week'?shift(first,7):view==='list'?shiftMonth(first,1):range.until;
  const buckets=useMemo(()=>{
    const all=[...(work?.data?.items??[]),...(external?.data?.items??[])];
    return byDay(all.filter(item=>!hidden.includes(item.kind)&&!hidden.includes('person:'+item.owner)),first,until);
  },[work,external,hidden,first,until]);
  const move=(step:number)=>setSelected(day=>view==='week'?shift(day,step*7):shiftMonth(day,step));
  const toggle=(id:string)=>setHidden(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);
  const owner=(item:ScheduleItem)=>people?.find(p=>p.id===item.owner);
  const color=(index:number)=>({'--person':colors[Math.max(0,index)%colors.length]} as CSSProperties);
  const style=(item:ScheduleItem)=>color(people?.findIndex(p=>p.id===item.owner)??0);
  const loading=!work||(showGoogle&&!external);
  const details=(day:string,rows:ScheduleItem[])=><section className="aj-day" key={day}>
    <h3>{dayTitle.format(dateAt(day))}</h3>
    {!rows.length&&!loading&&!work?.error&&<p>Sin eventos visibles para este día.</p>}
    {rows.map((item,index)=>{
      const body=<><time>{item.clock?(day===item.day?item.clock:'00:00')+' – '+(day===item.lastDay?item.endClock:'24:00'):'Todo el día'}</time><span><strong>{item.title}</strong><small>{shortKind[item.kind]} · {owner(item)?.name??'Mi calendario'}</small></span>{item.href&&<ArrowRight aria-hidden="true"/>}</>;
      const props={className:'aj-event',style:style(item)};
      return item.href?.startsWith('/')?<Link prefetch={false} key={index} {...props} href={item.href}>{body}</Link>:
        item.href?<a key={index} {...props} href={item.href} target="_blank" rel="noopener noreferrer">{body}</a>:<div key={index} {...props}>{body}</div>;
    })}
  </section>;
  return <section className="aj-board" aria-label="Calendario de trabajo">
    <div className="aj-cal-tools">
      <div className="aj-period">
        <button className="text-button" onClick={()=>setSelected(today)}>Hoy</button>
        <button aria-label="Periodo anterior" disabled={month==='1900-01'} onClick={()=>move(-1)}><ArrowLeft/></button>
        <button aria-label="Periodo siguiente" disabled={month==='2199-12'} onClick={()=>move(1)}><ArrowRight/></button>
        <h2 aria-live="polite">{monthTitle.format(dateAt(selected))}</h2>
      </div>
      <div role="group" aria-label="Vista del calendario" className="aj-views">{(Object.keys(views) as View[]).map(key=><button key={key} aria-pressed={key===view} onClick={()=>setView(key)}>{views[key]}</button>)}</div>
      <button className="icon-button" aria-label="Actualizar calendario" disabled={loading} onClick={()=>setRefresh(x=>x+1)}><Refresh2/></button>
      <button className="button" disabled={busy} onClick={()=>connected?create(selected):connect(false)}>{connected?<Add aria-hidden="true"/>:<GoogleCalendarBrandIcon/>}{connected?'Nueva reunión':'Conectar Google'}</button>
    </div>
    <div className="aj-cal-layout">
      <button type="button" className="aj-filter-toggle" aria-expanded={filters} onClick={()=>setFilters(current=>!current)}>{filters?'Ocultar filtros':team?'Calendarios del equipo y filtros':'Filtros del calendario'}{hidden.length?' · '+hidden.length+' ocultos':''}</button>
      <div className="aj-cal-filters" data-visible={filters}>
        <fieldset><legend>{team?'Calendarios del equipo':'Mi calendario'}</legend>
          {people?.map((p,i)=><label key={p.id} style={color(i)}><input type="checkbox" checked={!hidden.includes('person:'+p.id)} onChange={()=>toggle('person:'+p.id)}/>{p.own?'Mi agenda':p.name}</label>)}
        </fieldset>
        <fieldset><legend>Mostrar</legend>{Object.entries(kinds).map(([key,label])=>key==='google'&&!connected?null:<label key={key}>
          <input type="checkbox" checked={!hidden.includes(key)} onChange={()=>toggle(key)}/>{label}
        </label>)}</fieldset>
        <small>Hora de Ciudad de México</small>
        {team&&<details open={(!connected||external?.data?.needsScope)||undefined}><summary>Calendarios compartidos</summary>
          <p>Para ver otros eventos, pide a cada broker que comparta su calendario principal con tu correo en Google. Autoriza la lectura desde tu cuenta.</p>
          <button className="text-button" disabled={busy} onClick={()=>connect(true)}>Autorizar lectura</button>
        </details>}
      </div>
      <div className="aj-cal-body" aria-busy={loading}>
        {loading&&<div role="status">{work?'Consultando Google…':'Cargando calendario…'}</div>}
        {work?.error&&<p role="alert">No se pudo cargar AJ. {work.error}</p>}
        {googleError&&<div role="alert">No pudimos leer tu calendario de Google. {googleError}
          {authorize&&<button type="button" className="text-button" disabled={busy} onClick={()=>connect(team)}><GoogleCalendarBrandIcon/>{team?'Autorizar lectura de calendarios':'Renovar conexión'}</button>}
        </div>}
        {!!external?.data?.missing.length&&<p role="status">No se pudo leer Google Calendar de {external.data.missing.join(', ')}. Revisa los permisos compartidos.</p>}
        {(work?.data?.partial||external?.data?.partial)&&<p role="alert">Demasiados eventos para mostrar el periodo completo. Algunos resultados se omitieron.</p>}
        {view==='list'?<>
          {!loading&&!work?.error&&![...buckets.values()].some(rows=>rows.length)&&<p>Sin eventos visibles este mes.</p>}
          {[...buckets].map(([day,rows])=>rows.length?details(day,rows):null)}
        </>:<>
        <div className={'aj-days aj-'+view}>
          {['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map(label=><span key={label}>{label}</span>)}
          {[...buckets].map(([day,rows])=>{
            const limit=view==='week'?rows.length:3;
            return <button key={day} className="aj-cell" data-outside={day.slice(0,7)!==month} aria-pressed={day===selected} aria-current={day===today?'date':undefined}
              aria-label={dayTitle.format(dateAt(day))+', '+rows.length+(rows.length===1?' evento':' eventos')} disabled={day<'1900-01-01'||day>'2199-12-31'} aria-haspopup="dialog" onClick={()=>{setSelected(day);setDayOpen(true);}}>
              <span>{Number(day.slice(-2))}</span>
              {rows.slice(0,limit).map((item,i)=><span key={i} className="aj-strip" style={style(item)} title={[owner(item)?.name,shortKind[item.kind],item.title].join(' · ')}>{item.clock??shortKind[item.kind]} · {item.title}</span>)}
              {rows.length>limit&&<small>+{rows.length-limit} más</small>}
              {!!rows.length&&<b aria-hidden="true">{rows.slice(0,3).map((item,i)=><i key={i} style={style(item)}/>)}{rows.length>3?'⁺':''}</b>}
            </button>;
          })}
        </div>
        <Modal open={dayOpen} onClose={()=>setDayOpen(false)} title={dayTitle.format(dateAt(selected))} description="Hora de Ciudad de México"
          footer={<><button className="text-button" onClick={()=>setDayOpen(false)}>Cerrar</button><span className="modal-footer-spacer"/>
            {connected&&<button className="button" disabled={busy} onClick={()=>{setDayOpen(false);create(selected)}}><Add aria-hidden="true"/>Nueva reunión</button>}</>}>
          <div className="aj-board aj-day-panel">
            {work?.error&&<p role="alert">{work.error}</p>}
            {loading&&<p role="status">Cargando eventos…</p>}
            {googleError&&<p role="alert">Tu calendario de Google no está disponible.</p>}
            {details(selected,buckets.get(selected)??[])}
          </div>
        </Modal>
        </>}
      </div>
    </div>
  </section>;
}
