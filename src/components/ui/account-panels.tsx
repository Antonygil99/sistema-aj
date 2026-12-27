'use client';
import { isDossierTheme } from '@/modules/preferences';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { tourForPath } from '@/modules/help/tours';
import dynamic from 'next/dynamic';
import type { SettingsSection } from '../settings-dialog';
import { usePreferences } from './preferences';
import { useTours } from './tours';
type Role = 'USER' | 'ADMIN' | 'SUPERADMIN';
// Both panels download the first time they open; afterwards they stay mounted so their close animation plays.
const HelpCenter = dynamic(() => import('../help-center').then(module => module.HelpCenter), { ssr: false });
const SettingsDialog = dynamic(() => import('../settings-dialog').then(module => module.SettingsDialog), { ssr: false });
type AccountPanels = { openHelp: () => void; openSettings: (section?: SettingsSection) => void; darkActive: () => boolean; toggleDark: () => void };
const Context = createContext<AccountPanels | null>(null);
// The account panels (Help Center, Preferences) open from the sidebar account menu, the phone "Más" sheet and the
// notification panel, so they live once here instead of in each trigger.
export function AccountPanelsProvider({ role, children }: { role: Role; children: ReactNode }) {
  const pathname = usePathname();
  const { start } = useTours();
  const { preferences, update } = usePreferences();
  const [panel, setPanel] = useState<{ kind: 'help' } | { kind: 'settings'; section: SettingsSection } | null>(null);
  const [used, setUsed] = useState({ help: false, settings: false });
  // The gradient theme is dark-based, so the quick switch shows as on and turning it off goes back to light.
  const darkActive = useCallback(() => preferences.theme === 'dossier' || preferences.theme === 'dark' || preferences.theme === 'gradient' || (preferences.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches), [preferences.theme]);
  const value = useMemo<AccountPanels>(() => ({
    openHelp: () => { setUsed(current => ({ ...current, help: true })); setPanel({ kind: 'help' }); },
    openSettings: (section = 'apariencia') => { setUsed(current => ({ ...current, settings: true })); setPanel({ kind: 'settings', section }); },
    darkActive,
    toggleDark: () => update({ theme: isDossierTheme(preferences.theme) ? (darkActive() ? 'dossier-light' : 'dossier') : darkActive() ? 'light' : 'dark' }),
  }), [darkActive, preferences.theme, update]);
  return <Context.Provider value={value}>{children}
    {used.help ? <HelpCenter open={panel?.kind === 'help'} onClose={() => setPanel(null)} role={role} current={tourForPath(pathname)} onStart={id => { setPanel(null); start(id); }}/> : null}
    {used.settings ? <SettingsDialog open={panel?.kind === 'settings'} section={panel?.kind === 'settings' ? panel.section : 'apariencia'} onClose={() => setPanel(null)} role={role}/> : null}
  </Context.Provider>;
}
export function useAccountPanels() {
  const value = useContext(Context);
  if (!value) throw new Error('useAccountPanels requires AccountPanelsProvider');
  return value;
}
