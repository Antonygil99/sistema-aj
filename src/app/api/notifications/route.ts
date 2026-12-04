import {getAreaDb} from '@/modules/areas/db';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authenticate, apiError } from '@/lib/api';

import { logCutoff } from '@/modules/log-retention';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// The bell asks for full history and counters separately from background event polling.
export async function GET(request: Request) {
  const auth = await authenticate(request); if (auth.denied) return auth.denied;
  try {
    const params = new URL(request.url).searchParams;
    const sinceParam = params.get('since');
    const since = sinceParam ? new Date(z.iso.datetime({ offset: true }).parse(sinceParam)) : null;
    const mode = params.get('mode');
    const incremental = mode === 'events' || mode === 'summary';
    const after = incremental && since && params.has('after') ? z.string().min(1).max(100).parse(params.get('after')) : null;
    const db = getAreaDb(auth.actor), now = new Date();
    const eventFilter = { auditOnly: false, module: { notIn: ['whatsapp','canales-whatsapp'] } };
    const eventsQuery = since ? db.crmEvent.findMany({ where: {
      ...eventFilter,
      createdAt: { gte: logCutoff(now), lte: now },
      ...(after ? { OR: [{ createdAt: { gt: since } }, { createdAt: since, id: { gt: after } }] } : { AND: [{ createdAt: { gt: since } }] }),
      ...(!incremental && auth.actor.id ? { NOT: { actorId: auth.actor.id } } : {}),
    }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: incremental ? 21 : 20 }) : [];
    const serialize = (rows: Awaited<typeof eventsQuery>) => rows.map(row => ({ id: row.id, action: row.action, module: row.module, recordId: row.recordId, label: row.label, actorName: row.actorName, createdAt: row.createdAt.toISOString(), own: Boolean(auth.actor.id && row.actorId === auth.actor.id) }));
    function delta(rows: Awaited<typeof eventsQuery>) {
      const events = rows.slice(0, 20);
      const last = rows.length > 20 ? events.at(-1) : undefined;
      return { cursor: last?.createdAt.toISOString() ?? now.toISOString(), after: last?.id ?? null, events: serialize(events) };
    }
    const responseHeaders = { 'Cache-Control': 'private, no-store' };
    if (mode === 'events') return NextResponse.json(delta(await eventsQuery), { headers: responseHeaders });
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const week = new Date(today.getTime() + 7 * 86400000);
    const [events, recent, overdue, renewals, followUpsDue] = await Promise.all([
      eventsQuery,
      db.crmEvent.findMany({ where: { ...eventFilter, createdAt: { gte: logCutoff(now) } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 15 }),
      db.payment.count({ where: { archivedAt: null, status: { not: 'PAID' }, dueDate: { lt: today } } }),
      db.renewal.count({ where: { archivedAt: null, status: { in: ['PENDING', 'CONTACTED'] }, dueDate: { gte: today, lte: week } } }),
      // Follow-ups of active deliveries assigned to this person, due today or earlier.
      auth.actor.email ? db.activity.count({ where: { archivedAt: null, status: 'PENDING', kind: { not: null }, ownerEmail: auth.actor.email, dueDate: { lt: new Date(today.getTime() + 86400000) } } }) : 0,
    ]);
    return NextResponse.json({ ...delta(events), recent: serialize(recent), reminders: { overduePayments: overdue, renewalsThisWeek: renewals, followUpsDue } }, { headers: responseHeaders });
  } catch (error) { return apiError(error); }
}
