'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';
import { Activity, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Add, ArrowDown2, ArrowLeft, ArrowRight3, Call, Card, Category, ClipboardText, Copy, DocumentText, Edit2,
  Folder2, FolderOpen, Link2, More, People, RowVertical, SearchNormal1, ShieldTick, SidebarLeft, SidebarRight,
  Sms, TaskSquare, UserOctagon, type Icon } from './icons';
import { matchesSearch } from '@/modules/smart-search';
import { formatDate, formatMoney } from '@/modules/resources/config';
import { dossierLocation, folderTrail } from '@/modules/clientes/explorer';
import { ClientContacts, type ContactRow } from './client-contacts';
import { DossierEmails, type EmailHistoryItem } from './dossier-emails';
import type { DocumentRow, FolderRow } from './document-library';
import { CaseFolder } from './case-folder';
import { reachableFolders } from '@/modules/documentos/folder-view';
import { useToast } from './ui/toast';
import { apiFetch } from './ui/client-api';
import { Modal } from './ui/modal';
import { businessLineLabels, type BusinessLine } from '@/modules/areas/policy';

const loading = () => <p role="status" className="cx-empty">Cargando…</p>;
const Files = dynamic(() => import('./document-library').then(m => m.DocumentLibrary), { loading });
const Drive = dynamic(() => import('./drive-files').then(m => m.DriveFiles), { loading });
const Intake = dynamic(() => import('./client-intake-panel').then(m => m.ClientIntakePanel), { loading });
const Procedures = dynamic(() => import('./client-procedures-panel').then(m => m.ClientProceduresPanel), { loading });
const Wizard = dynamic(() => import('./dossier-wizard').then(m => m.DossierWizard), { loading });
const Finance = dynamic(() => import('./policy-finance-panel').then(m => m.PolicyFinancePanel), { loading });

type Policy = {
  id:string; number:string; product:string; insurer:string; status:string; start:string; end:string;
  premium:string; currency:string; frequency:string; source: ReactNode;
  delivery: { stage?:string; checks:number } | null;
  claims:{id:string; reference:string}[];
  payments:{ id:string; due:string; amount:string; currency:string; paid:boolean }[];
};
type Props = {
  client: {id:string; name:string; email:string|null; phone:string|null; taxId:string|null; status:string; referrals:number; origin?:{id:string; name:string}};
  today:string; policies:Policy[]; contacts:ContactRow[]; emails:EmailHistoryItem[]; sender:string;
  activities:{ id:string; title:string; status:string; dueDate:string|null }[];
  initialFolders:FolderRow[]; storage:{ configured:boolean; message?:string }; canEdit:boolean; canDelete:boolean;
  cleoProspects?:{id:string;line:BusinessLine;attempts:number}[];
};
const folderUrl = (id:string|null) => id ? 'carpeta-' + encodeURIComponent(id) : 'documentos';
const policyUrl = (p:Policy) => 'poliza-' + encodeURIComponent(p.id);
const financeUrl = (p:Policy) => 'pagos-' + encodeURIComponent(p.id);
const snapshot = () => location.hash + location.search;
const initial = () => '';
function subscribe(change: () => void) {
  window.addEventListener('hashchange', change);
  window.addEventListener('popstate', change);
  return () => { window.removeEventListener('hashchange', change); window.removeEventListener('popstate', change); };
}
function go(id: string, receipt?: string) {
  const url = new URL(location.href);
  url.hash = id;
  if (receipt) url.searchParams.set('recibo', receipt);
  else url.searchParams.delete('recibo');
  if (url.href !== location.href) history.pushState(null, '', url);
  window.dispatchEvent(new Event('hashchange'));
  window.scrollTo({ top: 0 });
}
function FileView({client, storage, sender, canEdit, canDelete, folder, onFolders}: Pick<Props,'client'|'storage'|'sender'|'canEdit'|'canDelete'> & {
  folder:string|null; onFolders:(data:FolderRow[])=>void;
}) {
  const [listing, setListing] = useState<{data:DocumentRow[];folders:FolderRow[];total:number}>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({clientId:client.id, take:'20'});
    if (folder) params.set('folderId',folder);
    apiFetch<NonNullable<typeof listing>>('/api/documents?' + params, {signal:controller.signal})
      .then(data => { if (!controller.signal.aborted) setListing(data); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [client.id, folder, attempt]);
  if (failed) return <div className="cx-empty" role="alert">No se pudo abrir esta carpeta. <button className="text-button" onClick={()=>{setFailed(false);setAttempt(attempt+1);}}>Reintentar</button></div>;
  if (!listing) return loading();
  return <Files initial={listing.data} initialTotal={listing.total} initialFolders={listing.folders} initialFolderId={folder}
    clientName={client.name} clientId={client.id} options={[]} canUpload={canEdit} canDelete={canDelete} userName={sender}
    configured={storage.configured} configurationMessage={storage.message} onBrowse={id=>go(folderUrl(id))} onFolders={onFolders}/>;
}

function Status({value}:{value:string}) {
  const tone = value === 'Activo' || value === 'Pagado' ? 'ok' : ['Cancelada','Vencido','Sin póliza vigente'].includes(value) ? 'bad' : 'wait';
  return <span className="cx-status" data-tone={tone}>{value}</span>;
}

function PolicyList({policies, today, payments = false}:{policies:Policy[]; today:string; payments?:boolean}) {
  const [grid, setGrid] = useState(false);
  const [query, setQuery] = useState('');
  const [reverse, setReverse] = useState(false);
  const filtered = policies.filter(p=>matchesSearch([p.number,p.product,p.insurer].join(' '), query));
  if (reverse) filtered.reverse();
  return <section className="cx-list">
    <div className="cx-listhead"><h2>{payments ? 'Pagos por póliza' : 'Pólizas'} <small>{filtered.length}</small></h2>
      {policies.length > 1 && <label className="cx-search"><SearchNormal1 size={16}/><input aria-label="Buscar póliza" type="search" placeholder="Buscar póliza" value={query} onChange={e=>setQuery(e.target.value)}/></label>}
      <div className="cx-switch" role="group" aria-label="Vista de pólizas">
        <button aria-label="Lista" title="Lista" aria-pressed={!grid} onClick={()=>setGrid(false)}><RowVertical size={16}/></button>
        <button aria-label="Cuadrícula" title="Cuadrícula" aria-pressed={grid} onClick={()=>setGrid(true)}><Category size={16}/></button>
      </div>
    </div>
    {!filtered.length ? <p className="cx-empty">{policies.length ? 'No hay coincidencias.' : 'Aún no hay pólizas en este expediente.'}</p> :
    <div className={grid?'cx-cards':'cx-rows'}>
      {!grid && <div className="cx-row cx-labels"><span>Póliza</span><button onClick={()=>setReverse(!reverse)}>Fin de vigencia {reverse?'↑':'↓'}</button><span>{payments?'Próximo recibo':'Prima total'}</span><span>{payments?'Cobranza':'Cobertura'}</span><span/></div>}
      {filtered.map(p=>{
        const next = p.payments.find(r=>!r.paid);
        const state = next ? next.due < today ? 'Vencido' : 'Pendiente' : p.payments.length ? 'Pagado' : 'Sin calendario';
        return <button className="cx-row" key={p.id} onClick={()=>go(payments ? financeUrl(p) : policyUrl(p))}>
          <span className="cx-policy"><ShieldTick size={21}/><span><strong>{p.insurer} · {p.number}</strong><small>{p.product}</small></span></span>
          <span><small>Fin de vigencia</small>{formatDate(p.end)}</span>
          <span><small>{payments?'Próximo recibo':'Prima total'}</small>{payments ? next ? formatDate(next.due) : '—' : formatMoney(p.premium,p.currency)+' '+p.currency}</span>
          <span><Status value={payments?state:p.status}/></span><ArrowRight3 size={15}/>
        </button>;
      })}
    </div>}
  </section>;
}

function PolicyDetail({policy:p,canEdit,finance}:{policy:Policy; canEdit:boolean; finance:boolean}) {
  return <section className="cx-detail">
    <div className="cx-listhead"><h2>{p.insurer} · {p.number}</h2><Status value={p.status}/></div>
    <p>{p.product}</p>
    <dl className="cx-facts">
      <div><dt>Vigencia</dt><dd>{formatDate(p.start)} – {formatDate(p.end)}</dd></div>
      <div><dt>Prima total</dt><dd>{formatMoney(p.premium,p.currency)} {p.currency}</dd></div>
      <div><dt>Periodicidad</dt><dd>{p.frequency}</dd></div>
    </dl>
    <div className="cx-actions">
      {finance ? <button className="button button-soft" onClick={()=>go(policyUrl(p))}>Ver póliza</button> :
        <button className="button" onClick={()=>go(financeUrl(p))}><Card/>Pagos y renovación</button>}
      {canEdit && <Link className="text-button" href={'/crm/polizas?q='+encodeURIComponent(p.number)+'&open='+encodeURIComponent(p.id)}><Edit2/>Editar póliza</Link>}
    </div>
    {finance ? <Finance key={p.id} policyId={p.id} canEdit={canEdit}/> : <>
      {p.delivery && <div className="cx-delivery"><span>Entrega · {p.delivery.stage} · {p.delivery.checks}/5</span><Link href={'/crm/entregas?open='+encodeURIComponent(p.id)}>Abrir entrega <ArrowRight3 size={14}/></Link></div>}
      {p.source}
      {p.claims.length > 0 && <><h3>Siniestros</h3>{p.claims.map(c=><Link key={c.id} className="text-button" href={'/crm/siniestros?q='+encodeURIComponent(c.reference)+'&open='+encodeURIComponent(c.id)}>{c.reference}</Link>)}</>}
    </>}
  </section>;
}

type Entry = { id:string; label:string; icon:Icon; count?:number; note?:string };
function Tree({sections,policies,folders,active,page,onSelect}:{sections:Entry[];policies:Policy[];folders:FolderRow[];active:string;page:string;onSelect:(id:string)=>void}) {
  const [query,setQuery] = useState('');
  const [closed,setClosed] = useState<string[]>([]);
  const toggle = (id:string) => setClosed(prev=>prev.includes(id)?prev.filter(x=>x!==id):[...prev,id]);
  const match = (value:string) => !query.trim() || matchesSearch(value,query);
  function branch(entry:Entry, children:ReactNode[] = []):ReactNode {
    const {id,label,icon:Glyph,count} = entry;
    const visible = children.filter(Boolean);
    if (!visible.length && !match(label)) return null;
    const expanded = !!query || !closed.includes(id);
    return <li key={id}>
      <div className="cx-branch" data-current={id===active} data-parent={id===page}>
        {visible.length > 0 && <button type="button" className="cx-chevron" aria-label={(expanded?'Contraer ':'Expandir ')+label} aria-expanded={expanded} onClick={()=>toggle(id)}>
          {expanded?<ArrowDown2 size={12}/>:<ArrowRight3 size={12}/>}</button>}
        <button type="button" className="cx-leaf" aria-current={id===active?'page':undefined} onClick={()=>onSelect(id)} title={label}>
          <Glyph size={16}/><span>{label}</span>{count!==undefined && <small>{count}</small>}
        </button>
      </div>
      {!!visible.length && expanded && <ul>{visible}</ul>}
    </li>;
  }
  const descendants = new Map<string|null, FolderRow[]>();
  for (const f of folders) {
    const group = descendants.get(f.parentId) ?? [];
    group.push(f); descendants.set(f.parentId,group);
  }
  function files(parent:string|null):ReactNode[] {
    return (descendants.get(parent)??[]).map(f=>branch({id:folderUrl(f.id),label:f.name,icon:folderUrl(f.id)===active?FolderOpen:Folder2},files(f.id)));
  }
  const items = sections.map(entry=>branch(entry,entry.id==='polizas'?
    policies.map(p=>branch({id:policyUrl(p), label:p.insurer+' · '+p.number,icon:DocumentText})):
    entry.id==='documentos'?files(null):[])).filter(Boolean);
  return <>
    <label className="cx-search"><SearchNormal1 size={16}/><input type="search" aria-label="Buscar en el árbol" placeholder="Buscar en el expediente" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    <nav aria-label="Carpetas del expediente" className="cx-tree">
      <ul>{branch({id:'resumen',label:'Resumen',icon:FolderOpen},items)}</ul>
      {!items.length && query && <p className="cx-empty">Sin coincidencias</p>}
    </nav>
  </>;
}

export function ClientExplorer(props: Props) {
  const {client,policies,today,activities,canEdit,sender} = props;
  const [folderRows,setFolders] = useState(props.initialFolders);
  const folders = reachableFolders(folderRows);
  const [contacts,setContacts] = useState(props.contacts);
  const [emails,setEmails] = useState(props.emails);
  const route = useSyncExternalStore(subscribe, snapshot, initial);
  const hash = route.split('?')[0];
  const {page,policyId,folderId} = dossierLocation(hash,policies,folders,canEdit);
  const policy = policies.find(p=>p.id===policyId);
  const [draft,setDraft] = useState(false);
  const [collapsed,setCollapsed] = useState(false);
  const [mobile,setMobile] = useState(false);
  const [menu,setMenu] = useState(false);
  const [info,setInfo] = useState(false);
  const menuBox = useRef<HTMLDivElement>(null);
  const toast = useToast();
  const pending = policies.flatMap(p=>p.payments.filter(r=>!r.paid).map(r=>({...r,policy:p}))).sort((a,b)=>a.due.localeCompare(b.due));
  const sections:Entry[] = [
    {id:'polizas',label:'Pólizas',icon:ShieldTick,count:policies.length,note:policies.length===1?'1 póliza':policies.length+' pólizas'},
    {id:'pagos',label:'Pagos',icon:Card,count:pending.length,note:pending.length===1?'1 pendiente':pending.length+' pendientes'},
    {id:'documentos',label:'Documentos',icon:DocumentText,count:folders.length || undefined,note:folders.length ? folders.length+(folders.length===1?' carpeta':' carpetas'):'Archivos del CRM'},
    {id:'contactos',label:'Contactos',icon:People,count:contacts.length,note:contacts.length===1?'1 adicional':contacts.length+' adicionales'},
    {id:'correos',label:'Correos',icon:Sms,count:emails.length,note:emails.length===20?'Últimos 20':emails.length===1?'1 mensaje':emails.length+' mensajes'},
    {id:'seguimiento',label:'Seguimiento',icon:TaskSquare,count:activities.length},
  ];
  if (canEdit) sections.push({id:'ficha-cliente',label:'Ficha del cliente',icon:UserOctagon},
    {id:'tramites-cliente',label:'Trámites',icon:ClipboardText},{id:'drive',label:'Google Drive',icon:Link2});
  const active = policy ? page==='pagos'?financeUrl(policy):policyUrl(policy) : folderId ? folderUrl(folderId):page;
  const label = sections.find(s=>s.id===page)?.label ?? (page==='nueva-poliza'?'Nueva póliza':'Resumen');
  const edit = '/crm/clientes?view=list&q='+encodeURIComponent(client.name)+'&open='+encodeURIComponent(client.id);
  const drive = '/drive?clientId='+encodeURIComponent(client.id);
  const tree = <Tree sections={sections} folders={folders} policies={policies} active={page==='pagos'?'pagos':active} page={page} onSelect={id=>{setMobile(false);go(id);}}/>;
  useEffect(()=>{
    if (!menu) return;
    function close(e:PointerEvent) { if(!menuBox.current?.contains(e.target as Node)) setMenu(false); }
    function escape(e:KeyboardEvent) { if(e.key==='Escape'){setMenu(false);menuBox.current?.querySelector('button')?.focus();} }
    document.addEventListener('pointerdown',close);
    document.addEventListener('keydown',escape);
    return ()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',escape);};
  },[menu]);
  async function copy() {
    setMenu(false);
    try { await navigator.clipboard.writeText(location.href); toast({kind:'success',title:'Enlace copiado',message:'Solo podrán abrirlo quienes tengan acceso al CRM.'}); }
    catch { toast({kind:'error',title:'No se pudo copiar el enlace'}); }
  }
  return <div className="cx-explorer" data-collapsed={collapsed}>
    <aside className="cx-sidebar">
      <div className="cx-bar"><Link prefetch={false} href="/crm/clientes?view=dossiers"><ArrowLeft size={16}/> Expedientes</Link>
        <button className="cx-tool" aria-label="Ocultar árbol" title="Ocultar árbol" onClick={()=>setCollapsed(true)}><SidebarLeft size={17}/></button></div>
      {tree}
    </aside>
    <div className="cx-main">
      <div className="cx-bar">
        {collapsed && <button className="cx-tool cx-desktop" aria-label="Mostrar árbol" onClick={()=>setCollapsed(false)}><SidebarRight size={17}/></button>}
        <button className="cx-tool cx-mobile" aria-label="Explorar expediente" onClick={()=>setMobile(true)}><SidebarRight size={19}/></button>
        <nav className="cx-crumbs" aria-label="Ruta del expediente" key={active} ref={node=>{if(node) node.scrollLeft=node.scrollWidth;}}>
          <button onClick={()=>go('resumen')}>Expediente</button><ArrowRight3 size={12}/>
          <button onClick={()=>go(page)}>{label}</button>
          {policy && <><ArrowRight3 size={12}/><strong>{policy.number}</strong></>}
          {folderTrail(folders,folderId??null).map(f=><span key={f.id}><ArrowRight3 size={12}/><button onClick={()=>go(folderUrl(f.id))}>{f.name}</button></span>)}
        </nav>
        <div className="cx-context" ref={menuBox}>
          <button className="cx-tool" aria-label="Opciones del expediente" aria-expanded={menu} onClick={()=>setMenu(!menu)}><More size={19}/></button>
          {menu && <div className="cx-menu" onClick={()=>setMenu(false)}>
            <button onClick={()=>setInfo(true)}><UserOctagon/>Datos del cliente</button>
            {canEdit && <Link href={edit}><Edit2/>Editar contacto</Link>}
            <button onClick={copy}><Copy/>Copiar enlace</button>
            {canEdit && <Link href={drive}><Link2/>Referencias de Drive</Link>}
            <Link href="/crm/clientes?view=dossiers"><ArrowLeft/>Todos los expedientes</Link>
          </div>}
        </div>
        {canEdit && page!=='nueva-poliza' && <button className="button cx-create" onClick={()=>{setDraft(true);go('nueva-poliza');}}><Add/>Nueva póliza</button>}
      </div>
      <div className="cx-body">
        <div className="cx-identity">
          <span className="cx-avatar" aria-hidden="true">{client.name.split(/\s+/).slice(0,2).map(w=>w[0]).join('')}</span>
          <div><h1><button title="Ver datos del cliente" onClick={()=>setInfo(true)}>{client.name}</button><Status value={client.status}/></h1>
            <div className="cx-meta">
              {client.phone && <a href={'tel:'+client.phone}><Call/>{client.phone}</a>}
              {client.email && <a href={'mailto:'+client.email}><Sms/>{client.email}</a>}
              {client.taxId && <span>RFC {client.taxId}</span>}
              <button onClick={()=>setInfo(true)}>Ver datos <ArrowRight3 size={12}/></button>
            </div>
          </div>
        </div>
        {canEdit && (draft || page==='nueva-poliza') && <Activity mode={page==='nueva-poliza'?'visible':'hidden'}>
          <Wizard clientId={client.id} onSaved={()=>{go('polizas');setDraft(false);}}/>
        </Activity>}
        {client.status==='Archivado' && <p className="notice">Expediente archivado. Puedes restaurarlo desde la lista de clientes.</p>}
        {page==='resumen' && <>
          <h2>Carpetas</h2>
          <div className="cx-folders">{sections.slice(0,5).map(entry=><button key={entry.id} onClick={()=>go(entry.id)}>
            <CaseFolder icon={entry.icon}/><strong>{entry.label}</strong><small>{entry.note}</small></button>)}</div>
          <PolicyList policies={policies} today={today}/>
          {Boolean(props.cleoProspects?.length)&&<div className="cx-next">
            <h2>Cotizaciones con Cleo</h2>
            {props.cleoProspects?.map(opportunity=><Link className="text-button" prefetch={false} key={opportunity.id}
              href={'/asistentes/cotizaciones/'+encodeURIComponent(opportunity.id)}>
              <ClipboardText size={16}/>{businessLineLabels[opportunity.line]} · {opportunity.attempts===1?'1 sesión':`${opportunity.attempts} sesiones`} <ArrowRight3 size={14}/>
            </Link>)}
          </div>}
          {pending.length>0 && <div className="cx-next">
            <h2>Recibos pendientes <small>{pending.length}</small></h2>
            {pending.slice(0,3).map(r=><button key={r.id} onClick={()=>go(financeUrl(r.policy),r.id)}>
              <Card size={18}/><strong>{r.policy.insurer} · {r.policy.number}</strong><span>{formatDate(r.due)}</span>
              <span>{formatMoney(r.amount,r.currency)} {r.currency}</span><Status value={r.due<today?'Vencido':'Pendiente'}/><ArrowRight3 size={14}/>
            </button>)}
            {pending.length>3 && <button className="text-button" onClick={()=>go('pagos')}>Ver todos los pagos</button>}
          </div>}
        </>}
        {policy ? <PolicyDetail key={route} policy={policy} canEdit={canEdit} finance={page==='pagos'}/> :
          (page==='pagos'||page==='polizas') && <PolicyList key={page} policies={policies} today={today} payments={page==='pagos'}/>}
        {page==='contactos' && <ClientContacts clientId={client.id} initial={contacts} onContacts={setContacts} canEdit={canEdit}/>}
        {page==='correos' && <DossierEmails clientId={client.id} clientName={client.name} senderName={sender} initial={emails} onHistory={setEmails} canSend={canEdit}/>}
        {page==='ficha-cliente' && <Intake clientId={client.id}/>}
        {page==='tramites-cliente' && <Procedures clientId={client.id}/>}
        {page==='documentos' && <FileView key={active} {...props} folder={folderId??null} onFolders={setFolders}/>}
        {page==='drive' && <><Link className="text-button" href={drive}><Link2/>Referencias vinculadas</Link><Drive clientId={client.id}/></>}
        {page==='seguimiento' && <section className="cx-next"><h2>Seguimiento</h2>
          {activities.length ? activities.map(a=><Link key={a.id} href={'/crm/actividades?q='+encodeURIComponent(a.title)+'&open='+encodeURIComponent(a.id)}>
            <TaskSquare size={18}/><strong>{a.title}</strong><span>{formatDate(a.dueDate)}</span><span>{a.status==='DONE'?'Completada':'Pendiente'}</span><ArrowRight3 size={14}/></Link>) : <p className="cx-empty">No hay actividades registradas.</p>}
        </section>}
      </div>
    </div>
    <Modal open={mobile} title="Explorar expediente" onClose={()=>setMobile(false)} size="sm" className="cx-modal">
      <Link className="text-button" href="/crm/clientes?view=dossiers"><ArrowLeft/>Todos los expedientes</Link>{tree}
    </Modal>
    <Modal open={info} title="Datos del cliente" onClose={()=>setInfo(false)} size="sm" className="cx-modal"
      footer={<><button className="text-button" onClick={()=>setInfo(false)}>Cerrar</button>{canEdit && <Link className="button" href={edit}><Edit2/>Editar contacto</Link>}</>}>
      <dl className="cx-info">{[['Nombre',client.name],['Correo',client.email],['Teléfono',client.phone],['RFC',client.taxId],['Referidos',String(client.referrals)]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v||'Sin registrar'}</dd></div>)}</dl>
      {client.origin && <Link className="text-button" href={'/crm/prospectos?q='+encodeURIComponent(client.origin.name)+'&open='+encodeURIComponent(client.origin.id)}>Ver diagnóstico de origen</Link>}
      <p className="lead-small">La cobertura vigente y los recibos pendientes se muestran por separado.</p>
    </Modal>
  </div>;
}
