import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/session';
import { hasRole, normalizeEmail } from '@/lib/access-policy';
import { pilotAllowed } from '@/agents/crew-server';
import { getAreaDb } from '@/modules/areas/db';
import { coverageState, frequencies } from '@/modules/clientes/dossier-policy';
import { mexicoDay } from '@/modules/email/notices';
import { emailHistory, listContacts } from '@/modules/email/server';
import { folderSelect } from '@/modules/documentos/folders';
import { completedChecks, deliveryStage, stages } from '@/modules/polizas/delivery';
import { recordPageView } from '@/modules/page-events';
import { storageStatus } from '@/integrations/r2/server';
import { PolicySourceDetails } from '@/components/policy-source-details';
import { ClientExplorer } from '@/components/client-explorer';

export default async function Dossier({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const db = getAreaDb(user);
  const client = await db.client.findUnique({
    where: { id },
    include: {
      policies: {
        where: { archivedAt: null }, orderBy: { endDate: 'desc' },
        include: {
          payments: { where: { archivedAt: null }, orderBy: { dueDate: 'asc' },
            select: { id: true, dueDate: true, amount: true, currency: true, status: true } },
          claims: { where: { archivedAt: null }, select: { id: true, reference: true } },
          activities: { where: { archivedAt: null, kind: { not: null } }, select: { kind: true, status: true, dueDate: true } },
        },
      },
      activities: { where: { archivedAt: null }, orderBy: { createdAt: 'desc' }, take: 20,
        select: { id: true, title: true, status: true, dueDate: true } },
      convertedFrom: { select: { id: true, name: true } }, _count: { select: { referrals: true } },
    },
  });
  if (!client) notFound();
  await recordPageView(user, 'expedientes', client.id, client.name);
  const [contacts, emails, folders, cleoProspects] = await Promise.all([
    listContacts(id), emailHistory(id),
    db.documentFolder.findMany({ where: { clientId: id, archivedAt: null }, orderBy: { name: 'asc' }, select: folderSelect }),
    pilotAllowed(user) ? db.prospect.findMany({
      where:{ownerEmail:normalizeEmail(user.email),OR:[{clientId:id},{convertedClientId:id}]},
      select:{id:true,line:true,_count:{select:{cleoQuoteAttempts:true}}},orderBy:{createdAt:'desc'},take:8,
    }) : [],
  ]);
  const today = mexicoDay(new Date());
  const canEdit = hasRole(user.role, 'ADMIN') && !client.archivedAt;
  const storage = storageStatus();
  const day = (date: Date) => date.toISOString().slice(0, 10);
  const policies = client.policies.map(p => ({
    id: p.id, number: p.number, insurer: p.insurer, product: p.product, claims: p.claims,
    status: p.status === 'CANCELLED' ? 'Cancelada' : coverageState([p], today),
    start: day(p.startDate), end: day(p.endDate), premium: p.premium.toFixed(2), currency: p.currency,
    frequency: frequencies[p.paymentFrequency as keyof typeof frequencies] || 'Sin registrar',
    source: <PolicySourceDetails source={p.sourceData}/>,
    delivery: p.status === 'ACTIVE' ? { stage: stages.find(s => s.id === deliveryStage(p, p.activities))?.label, checks: completedChecks(p) } : null,
    payments: p.payments.map(r => ({ id: r.id, due: day(r.dueDate), amount: r.amount.toString(), currency: r.currency, paid: r.status === 'PAID' })),
  }));
  return <ClientExplorer key={id}
    client={{ id, name: client.name, email: client.email, phone: client.phone, taxId: client.taxId,
      status: client.archivedAt ? 'Archivado' : coverageState(client.policies, today),
      referrals: client._count.referrals, origin: client.convertedFrom[0] }}
    today={today} policies={policies} contacts={contacts} emails={emails} sender={user.name}
    activities={client.activities.map(a => ({ ...a, dueDate: a.dueDate ? day(a.dueDate) : null }))}
    initialFolders={folders.map(f => ({ ...f, updatedAt: f.updatedAt.toISOString() }))}
    cleoProspects={cleoProspects.map(row=>({id:row.id,line:row.line,attempts:row._count.cleoQuoteAttempts}))}
    storage={{ configured: storage.configured, message: canEdit ? storage.message : undefined }}
    canEdit={canEdit} canDelete={canEdit && user.role === 'SUPERADMIN'}/>;
}
