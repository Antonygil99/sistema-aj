import { pilotAllowed } from '@/agents/crew-server';
import { requireUser } from '@/lib/session';
import { getPreferences } from '@/modules/preferences-server';
import { WorkspaceShell } from '@/components/workspace-shell';
import './theme.css';
import './workspace.css';
import './help.css';
import './dossier.css';
import './dossier-modules.css';
import './client-explorer.css';
export const dynamic = 'force-dynamic';
export default async function WorkspaceLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await requireUser();
  const preferences = await getPreferences(user.email);
  return <WorkspaceShell user={{ pilot:pilotAllowed(user), name: user.name, email: user.email, image: user.image, role: user.role,productLines:user.productLines }} preferences={preferences}>{children}</WorkspaceShell>;
}
