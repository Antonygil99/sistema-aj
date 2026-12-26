import 'server-only';
import type { Actor } from '@/lib/api';
import { cachedCrmRead } from '@/lib/crm-cache';
import { getAreaDb } from '@/modules/areas/db';
import { logCutoff } from '@/modules/log-retention';

export async function notificationFeed(actor: Actor, mode: string | null, since: Date | null, after: string | null, now = new Date()) {
  const incremental = mode === 'events' || mode === 'summary';
  const db = getAreaDb(actor);
  const eventFilter = { auditOnly: false, module: { notIn: ['whatsapp','canales-whatsapp'] } };
  const eventsQuery = since ? db.crmEvent.findMany({ where: {
    ...eventFilter,
    createdAt: { gte: logCutoff(now), lte: now },
    ...(after ? { OR: [{ createdAt: { gt: since } }, { createdAt: since, id: { gt: after } }] } : { AND: [{ createdAt: { gt: since } }] }),
    ...(!incremental && actor.id ? { NOT: { actorId: actor.id } } : {}),
  }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: incremental ? 21 : 20 }) : [];
  const serialize = (rows: Awaited<typeof eventsQuery>) => rows.map(row => ({ id: row.id, action: row.action, module: row.module, recordId: row.recordId, label: row.label, actorName: row.actorName, createdAt: row.createdAt.toISOString(), own: Boolean(actor.id && row.actorId === actor.id) }));
  function delta(rows: Awaited<typeof eventsQuery>) {
    const events = rows.slice(0, 20);
    const last = rows.length > 20 ? events.at(-1) : undefined;
    return { cursor: last?.createdAt.toISOString() ?? now.toISOString(), after: last?.id ?? null, events: serialize(events) };
  }
  if (mode === 'events') return delta(await eventsQuery);
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const week = new Date(today.getTime() + 7 * 86400000);
  // The cursor always comes from a live read. A cached snapshot must not skip new events.
  const [events, summary] = await Promise.all([eventsQuery, cachedCrmRead('notifications', actor, today, async () => {
    const [recent, overdue, renewals, followUpsDue] = await Promise.all([
      db.crmEvent.findMany({ where: { ...eventFilter, createdAt: { gte: logCutoff(now), lte: now } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 15 }),
      db.payment.count({ where: { archivedAt: null, status: { not: 'PAID' }, dueDate: { lt: today } } }),
      db.renewal.count({ where: { archivedAt: null, status: { in: ['PENDING', 'CONTACTED'] }, dueDate: { gte: today, lte: week } } }),
      // Follow-ups of active deliveries assigned to this person, due today or earlier.
      actor.email ? db.activity.count({ where: { archivedAt: null, status: 'PENDING', kind: { not: null }, ownerEmail: actor.email, dueDate: { lt: new Date(today.getTime() + 86400000) } } }) : 0,
    ]);
    return { captured: now.toISOString(), recent: serialize(recent), reminders: { overduePayments: overdue, renewalsThisWeek: renewals, followUpsDue } };
  })]);
  const { captured, ...feed } = summary;
  const change = delta(events);
  const cutoff = logCutoff(now).toISOString();
  const recent = new Map(feed.recent.filter(item => item.createdAt >= cutoff).map(item => [item.id, item]));
  for (const event of change.events) recent.set(event.id, event);
  return {
    ...change, cursor: since ? change.cursor : captured, reminders: feed.reminders,
    recent: [...recent.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)).slice(0, 15),
  };
}
