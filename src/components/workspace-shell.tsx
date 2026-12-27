'use client';
import { isDossierTheme } from '@/modules/preferences';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRight3, SidebarLeft, SidebarRight } from '@/components/icons';
import { rememberAfterLogin } from '@/lib/login-profile';
import { modules, type ModuleSlug } from '@/modules/catalog';
import { WorkspaceNavigation } from './workspace-navigation';
import { AccountMenu, type AccountUser } from './account-menu';
import { ToastProvider } from './ui/toast';
import { ConfirmProvider } from './ui/confirm';
import { UploadProvider } from './ui/upload-manager';
import { NotificationCenter } from './ui/notifications';
import { MobileNav } from './ui/mobile-nav';
import { CommandSearch } from './ui/command-search';
import { PreferencesProvider, usePreferences } from './ui/preferences';
import { TourProvider } from './ui/tours';
import { AccountPanelsProvider } from './ui/account-panels';
import { TooltipLayer } from './ui/tooltip-layer';
import type { Preferences } from '@/modules/preferences';
import {BrokerScopeProvider} from './ui/broker-scope';
const groups: { label: string; slugs: ModuleSlug[] }[] = [
  { label: 'Relaciones', slugs: ['prospectos', 'clientes', 'cotizaciones'] },
  { label: 'Operación', slugs: ['polizas', 'entregas', 'pagos', 'renovaciones', 'siniestros'] },
  { label: 'Organización', slugs: ['productos', 'documentos', 'actividades'] },
];
const roles = { USER: 'Usuario', ADMIN: 'Administrador', SUPERADMIN: 'Superadmin' };
export function WorkspaceShell({ children, user, preferences }: { children: ReactNode; user: AccountUser; preferences: Preferences }) {
  useEffect(() => { rememberAfterLogin(user); }, [user]);
  return <BrokerScopeProvider actor={user}><PreferencesProvider initial={preferences}><WorkspaceFrame user={user}>{children}</WorkspaceFrame></PreferencesProvider></BrokerScopeProvider>;
}
// The theme attribute is server-rendered on the shell (no flash) and mirrored on <html> for what lives in <body>.
function WorkspaceFrame({ children, user }: { children: ReactNode; user: AccountUser }) {
  const { preferences } = usePreferences();
  const dossier = isDossierTheme(preferences.theme);
  const palette = dossier ? (preferences.theme === 'dossier' ? 'dark' : 'light') : preferences.theme;
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = palette;
    return () => { delete root.dataset.theme; };
  }, [palette]);
  const pathname = usePathname();
  const [compact, setCompact] = useState(false);
  // After client-side navigation, move focus to the new content so keyboard and screen-reader users start there.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    document.getElementById('workspace-content')?.focus({ preventScroll: true });
  }, [pathname]);
  const current = modules.find(item => pathname === `/crm/${item.slug}` || pathname.startsWith(`/crm/${item.slug}/`));
  const title = current?.label ?? (pathname === '/drive' ? 'Google Drive' : pathname === '/recursos' ? 'Recursos' : pathname === '/revision' ? 'Por revisar' : pathname === '/usuarios' ? 'Usuarios y accesos' : pathname === '/logs' ? 'Registro de actividad' : pathname === '/agenda' ? (user.role==='SUPERADMIN'?'Agenda del equipo':'Mi agenda') : pathname === '/avisos' ? 'Avisos a clientes' : pathname === '/asistentes' ? 'Asistentes' : pathname === '/gmail' ? 'Gmail' : pathname === '/whatsapp' ? 'WhatsApp' : pathname.startsWith('/importaciones') ? 'Importar contactos' : pathname.startsWith('/conexiones') ? 'Conexiones' : pathname === '/novedades' ? 'Novedades' : pathname.startsWith('/tramites') ? 'Trámites' : 'Resumen');
  // The gradient theme is the minimal one: icon-only sidebar with tooltips, so it is always compact.
  const iconsOnly = dossier || compact || preferences.theme === 'gradient';
  return <div className={`shell workspace${iconsOnly ? ' is-compact' : ''}`} data-module={current?.slug??pathname.split('/')[1]} data-theme={palette} data-layout={dossier ? 'dossier' : undefined}><ToastProvider><ConfirmProvider><UploadProvider><TourProvider role={user.role}><AccountPanelsProvider role={user.role}>
    <a href="#workspace-content" className="workspace-skip">Ir al contenido</a>
    <aside className="workspace-sidebar">
      <div className="sidebar-brand-row"><Link href="/" className="workspace-brand" aria-label="Sistema AJ, inicio"><span className="workspace-mark">aj</span><span className="sidebar-label brand-wordmark">Sistema AJ<small>Tu espacio de trabajo</small></span></Link><button className="sidebar-toggle" aria-label={compact ? 'Ampliar menú' : 'Contraer menú'} aria-expanded={!compact} onClick={() => setCompact(value => !value)}>{compact ? <SidebarRight/> : <SidebarLeft/>}</button></div>
      <WorkspaceNavigation pilot={user.pilot} key={pathname} role={user.role}/>
      {!dossier && <div className="sidebar-account"><AccountMenu user={user} roleLabel={roles[user.role]}/></div>}
    </aside>
    {/* Outside the main panel so it can sit in the topbar on desktop and beside the brand on phones (CSS places it). */}
    <div className="workspace-access"><span className="access-dot"/><span className="access-label">Acceso privado</span><NotificationCenter/><CommandSearch role={user.role}/>{dossier && <AccountMenu user={user} roleLabel={roles[user.role]} topbar/>}</div>
    <div className="main workspace-main"><header className="workspace-topbar"><div className="workspace-breadcrumb"><Link href="/">Espacio AJ</Link><ArrowRight3 aria-hidden="true"/><span>{title}</span></div></header><main id="workspace-content" tabIndex={-1} className="workspace-content">{children}</main><footer className="workspace-footer"><span>Sistema AJ</span><Link href="/novedades">Novedades y mejoras</Link><span>Seguros, relaciones y seguimiento.</span></footer></div>
    <MobileNav groups={groups} user={{ ...user, roleLabel: roles[user.role] }}/>
    </AccountPanelsProvider></TourProvider></UploadProvider></ConfirmProvider></ToastProvider><TooltipLayer/><div id="workspace-portal" className="workspace-portal"/>
  </div>;
}
