import './agenda.css';
import { localCalendarInput } from '@/modules/calendar/types';
import { requireUser } from '@/lib/session';
import { normalizeEmail } from '@/lib/access-policy';
import { calendarOverview } from '@/modules/calendar/server';
import { CalendarManager } from '@/components/calendar-manager';
export default async function Agenda({ searchParams }: { searchParams: Promise<{ calendar?: string }> }) {
  const user = await requireUser();
  const initial = await calendarOverview(user.id, normalizeEmail(user.email));
  const result = (await searchParams).calendar;
  const team = user.role === 'SUPERADMIN';
  const today = localCalendarInput(new Date().toISOString()).slice(0,10);
  return <><h1>{team?'Agenda del equipo':'Mi agenda'}</h1><p className="lead">{team?'Combina las agendas de AJ y los calendarios de Google que te hayan compartido.':'Revisa tus reuniones, actividades y vencimientos en un solo lugar.'}</p><CalendarManager team={team} today={today} initial={initial} connectionResult={result}/></>;
}
