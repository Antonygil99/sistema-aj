import {cachedSearchWhere} from '@/modules/smart-search-server';
import Link from 'next/link';
import { Add, UserOctagon, SearchNormal1 } from '@/components/icons';
import { getAreaDb } from '@/modules/areas/db';
import { CaseFolder } from './case-folder';
import { mexicoDay } from '@/modules/email/notices';
import { requireUser } from '@/lib/session';
import { hasRole } from '@/lib/access-policy';
import { coverageState } from '@/modules/clientes/dossier-policy';
import { formatDate, formatMoney } from '@/modules/resources/config';
import { EmptyState } from './ui/empty-state';
import { LinkPending } from './ui/link-pending';
import { ClientViewSwitch } from './client-view-switch';
import { pendingIntakes } from '@/modules/intake/server';
const PAGE = 24;
export async function DossiersPage({ query = '', page = 0 }: { query?: string; page?: number }) {
  const user = await requireUser();
  const canEdit = hasRole(user.role, 'ADMIN');
  const db = getAreaDb(user);
  const today = mexicoDay(new Date());
  const q = query.trim().slice(0, 100);
  const skip = Math.max(0, Math.min(10000, page)) * PAGE;
  const where = { archivedAt: null, ...await cachedSearchWhere('clientes',q,user) };
  const [clients, total, pendingForms] = await Promise.all([
    db.client.findMany({ where, skip, take: PAGE, orderBy: [{name:'asc'}, {id:'asc'}],
      select: { id:true, name:true, email:true, phone:true, policies: { where: { archivedAt: null },
        select: { status:true, startDate:true, endDate:true,
          payments: { where: { archivedAt: null, status: { not: 'PAID' } }, orderBy: { dueDate: 'asc' },
            take: 1, select: { amount:true, currency:true, dueDate:true } } } } } }),
    db.client.count({ where }),
    canEdit ? pendingIntakes(user) : Promise.resolve([]),
  ]);
  const newButton = canEdit ? <Link className="button" href="/crm/clientes/nuevo"><Add aria-hidden="true"/>Nuevo expediente</Link> : null;
  return <>
    <div className="resource-toolbar"><ClientViewSwitch current="dossiers"/><span className="resource-count">{total} expediente{total === 1 ? '' : 's'}</span>{canEdit?<Link className="button button-soft" href="/importaciones?destino=clientes">Importar</Link>:null}{newButton}</div>
    {pendingForms.length?<section className="document-panel"><h2>Fichas recibidas por revisar</h2><p className="lead-small">Respuestas manuales o externas guardadas en el CRM. Revisa la ficha antes de incorporar cambios.</p><div className="wizard-actions">{pendingForms.map(form=><Link className="button button-soft" key={form.client.id} href={`/crm/clientes/${form.client.id}#ficha-cliente`}>{form.client.name} · versión {form.revision}</Link>)}</div></section>:null}
    <form className="resource-filters"><input type="hidden" name="view" value="dossiers"/><label className="search-field"><SearchNormal1 aria-hidden="true"/><span className="sr-only">Buscar expediente</span><input name="q" type="search" defaultValue={q} placeholder="Nombre, póliza, RFC, correo o teléfono" maxLength={100}/></label><button className="button button-soft">Buscar</button></form>
    {clients.length ? <div className="cx-directory">{clients.map(client => {
      const next = client.policies.flatMap(policy => policy.payments).sort((a,b)=>a.dueDate.getTime()-b.dueDate.getTime())[0];
      const status = coverageState(client.policies,today);
      const overdue = next && next.dueDate.toISOString().slice(0,10) < today;
      return <Link key={client.id} prefetch={false} href={'/crm/clientes/'+client.id}>
        <LinkPending/><CaseFolder icon={UserOctagon}/>
        <strong>{client.name}</strong>
        <small>{client.policies.length} {client.policies.length===1?'póliza':'pólizas'} · {status}</small>
        <small>{client.email || client.phone || 'Sin contacto registrado'}</small>
        {next && <small className={overdue?'cx-overdue':''}>{overdue?'Vencido':'Recibo'} · {formatDate(next.dueDate.toISOString())} · {formatMoney(next.amount.toString(),next.currency)}</small>}
      </Link>;
    })}</div>
    : <EmptyState illustration={q ? 'busqueda' : 'clientes'} title={q ? 'Ningún expediente coincide' : 'Abre tu primer expediente'} message={q ? 'Prueba con otro nombre, correo o teléfono.' : 'Cada expediente reúne al cliente, sus pólizas, sus recibos y sus documentos.'} action={q ? <Link className="button button-soft" href="/crm/clientes?view=dossiers">Limpiar búsqueda</Link> : newButton ?? undefined}/>}
    {total > PAGE ? <div className="document-pagination">{skip > 0 ? <Link href={`?view=dossiers&q=${encodeURIComponent(q)}&page=${page - 1}`}>Anterior</Link> : <span/>}<span>{skip + 1}–{Math.min(skip + PAGE, total)} de {total}</span>{skip + PAGE < total ? <Link href={`?view=dossiers&q=${encodeURIComponent(q)}&page=${page + 1}`}>Siguiente</Link> : <span/>}</div> : null}
  </>;
}
