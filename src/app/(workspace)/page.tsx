import {pilotAllowed} from '@/agents/crew-server';
import { HomeIntegrations } from '@/components/home-integrations';
import './home-integrations.css';
import { requireUser } from '@/lib/session';
import { normalizeEmail } from '@/lib/access-policy';

import { dashboardView } from '@/modules/metrics/server';
import { DashboardOverview } from '@/components/dashboard-overview';
export default async function Dashboard({ searchParams }: { searchParams: Promise<{ owner?: string }> }) {
  const user = await requireUser();
  const me = normalizeEmail(user.email);
  const ownerParam = (await searchParams).owner;
  const owner = ownerParam === 'me' ? me : ownerParam && ownerParam !== 'all' ? normalizeEmail(ownerParam).slice(0, 254) : null;
  const { m, teammates } = await dashboardView({ ...user, email: me }, owner);
  return <DashboardOverview integrations={<HomeIntegrations user={{...user,email:me}}/>} m={m} owner={owner} me={{ email: me, name: user.name, image: user.image }} teammates={teammates} showAssistants={pilotAllowed(user)}/>;
}
