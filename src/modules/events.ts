import 'server-only';
import { after } from 'next/server';
import { invalidateCrmCache } from '@/lib/crm-cache';
import { getDb } from '@/lib/db';
import type { Actor } from '@/lib/api';
import type { Prisma } from '@/generated/prisma/client';
export type EventAction = 'created' | 'updated' | 'archived' | 'restored' | 'deleted' | 'uploaded' | 'moved' | 'renamed' | 'downloaded' | 'viewed' | 'signed_in' | 'signed_out' | 'access_changed' | 'emailed';
function eventRow(actor: Actor, action: EventAction, module: string, recordId: string, label: string, details?: Prisma.InputJsonObject) {
  return { action, module, recordId, label: label.slice(0, 250) || 'Registro', actorId: actor.id, actorName: actor.name.slice(0, 120), actorEmail: actor.email, actorRole: actor.role, details,
    auditOnly: ['downloaded', 'viewed', 'signed_in', 'signed_out', 'access_changed'].includes(action) || ['preferencias', 'agenda','whatsapp','canales-whatsapp','drive'].includes(module) };
}
// Transactional calls create their event before commit. Wait for the request to finish
// and coalesce the events in a bulk import into one revision change per actor.
const scheduled = new WeakSet<Actor>();
export function eventData(...args: Parameters<typeof eventRow>) {
  const actor = args[0];
  if (!scheduled.has(actor)) {
    try {
      after(async () => {
        scheduled.delete(actor);
        await invalidateCrmCache();
      });
      scheduled.add(actor);
    } catch { /* Outside Next requests (offline imports) the short TTL still applies. */ }
  }
  return eventRow(...args);
}

// Best effort: the business change already happened, so a failed audit write is logged, never surfaced.
export async function recordEvent(actor: Actor, action: EventAction, module: string, recordId: string, label: string, details?: Prisma.InputJsonObject) {
  try {
    await getDb().crmEvent.create({ data: eventRow(actor, action, module, recordId, label, details) });
  } catch { console.error('CRM_EVENT_NOT_RECORDED'); }
  if (!['viewed', 'downloaded', 'signed_in', 'signed_out'].includes(action) && module !== 'preferencias') {
    await invalidateCrmCache();
  }
}
