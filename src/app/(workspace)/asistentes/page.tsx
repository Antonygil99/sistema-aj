import { notFound } from 'next/navigation';
import { crewState, pilotAllowed } from '@/agents/crew-server';
import { CrewWorkspace } from '@/components/crew-workspace';
import '../gmail/gmail.css';
import './crew.css';
import { requireUser } from '@/lib/session';
import { hasRole, normalizeEmail } from '@/lib/access-policy';
import { agents, isAgentId } from '@/agents/catalog';
import { aiConfigured, modelLabel } from '@/agents/server';
import { getPreferences } from '@/modules/preferences-server';
import { recordPageView } from '@/modules/page-events';
import { AssistantsWorkspace } from '@/components/assistants-workspace';
export const dynamic = 'force-dynamic';
export default async function Asistentes({ searchParams }: { searchParams: Promise<{ agente?: string; modo?: string }> }) {
  const user=await requireUser('ADMIN');
  if(!pilotAllowed(user))notFound();
  const {agente:requested,modo}=await searchParams;
  await recordPageView(user,'asistentes','asistentes','Asistentes');
  if(user.role!=='SUPERADMIN'||(modo!=='interno'&&(!isAgentId(requested)||requested==='entrega-poliza'))){
    return <CrewWorkspace key={user.id} initial={await crewState(user.id)} userId={user.id} email={user.email} admin={user.role==='SUPERADMIN'}/>;
  }
  const preferences = await getPreferences(normalizeEmail(user.email));

  return <><div className="eyebrow">RUTA AJ</div><h1>Asistentes</h1>
    <p className="lead-small">Herramientas de administración fuera del presupuesto del piloto.</p>
    <AssistantsWorkspace initialAgent={isAgentId(requested) && requested!=='entrega-poliza' ? requested : agents[0].id} configured={aiConfigured()} canAct={hasRole(user.role, 'ADMIN')} isSuperadmin={user.role === 'SUPERADMIN'} modelLabel={modelLabel(preferences.assistantModel)} senderName={user.name}/>
  </>;
}
