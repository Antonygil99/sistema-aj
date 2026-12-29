import type { ReactNode } from 'react';
import { requireUser } from '@/lib/session';
import { isViewKey } from '@/modules/preferences';
import { getPreferences } from '@/modules/preferences-server';
import { hasRole } from '@/lib/access-policy';
import { listResource } from '@/modules/resources/server';
import { redact } from '@/modules/resources/rules';
import { resources, type ResourceSlug, type Row } from '@/modules/resources/config';
import { ResourceManager } from './resource-manager';
import { pilotAllowed } from '@/agents/crew-server';
export async function ResourcePage({ slug, query = '', openId, toolbarStart,insurerId,initialValues }: { slug: ResourceSlug; query?: string; openId?: string; toolbarStart?: ReactNode;insurerId?:string;initialValues?:Record<string,string> }) {
  const user = await requireUser();
  const q = query.trim().slice(0, 100);
  // Pipeline boards show every active record at once; plain tables page by 20. The user's last view wins.
  const preferences = await getPreferences(user.email);
  const view = resources[slug].board && !(isViewKey(slug) && preferences.views[slug] === 'list') ? 'board' : 'list';
  const result = await listResource(slug, { take: view === 'board' ? 100 : 20, skip: 0, q,...(insurerId?{insurerId}:{}) },user);
  // Decimals and dates must cross into the client component as plain JSON.
  const initial = JSON.parse(JSON.stringify({ data: result.data.map(row => redact(slug, row, user.role)), total: result.total })) as { data: Row[]; total: number };
  return <ResourceManager key={`${slug}:${insurerId??''}:${q}:${openId ?? ''}`} slug={slug} insurerId={insurerId} initialValues={initialValues} initial={initial} initialQuery={q} canEdit={hasRole(user.role, 'ADMIN')} canDelete={user.role === 'SUPERADMIN'} openId={openId?.slice(0, 100)} initialView={view} toolbarStart={toolbarStart}
    cleoQuotes={slug==='prospectos'&&pilotAllowed(user)}/>;
}
