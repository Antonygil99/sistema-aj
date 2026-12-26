import { pausedWhatsAppResponse } from '@/modules/whatsapp/availability';
import {getAreaDb} from '@/modules/areas/db';
import {cachedSearchWhere} from '@/modules/smart-search-server';
import { authenticate, apiError } from '@/lib/api';

import { ownChannels, channelCredentials } from '@/modules/whatsapp/channels';
import { z } from 'zod';
export const runtime = 'nodejs';
export async function GET(request: Request) {
  const paused = pausedWhatsAppResponse(); if (paused) return paused;
  const auth = await authenticate(request); if (auth.denied) return auth.denied;
  try {
    const { q, skip } = z.object({ q: z.string().trim().max(100).default(''), skip: z.coerce.number().int().min(0).max(100000).default(0) }).parse(Object.fromEntries(new URL(request.url).searchParams));
    const channels=await ownChannels(auth.actor),scope={phoneNumberId:{in:channels.flatMap(c=>c.phoneNumberId?[c.phoneNumberId]:[])}};
    const channelInfo = channels.map(c => ({id:c.id,name:c.name,configured:Boolean(channelCredentials(c)),linked:Boolean(c.phoneNumberId)}));
    const headers = { 'Cache-Control': 'private, no-store' };
    if (!scope.phoneNumberId.in.length) return Response.json({ rows: [], total: 0, open: 0, sendingConfigured: false, channels: channelInfo }, { headers });
    const db = getAreaDb(auth.actor), where = {...scope,...await cachedSearchWhere('whatsapp',q,auth.actor)};
    const [rows, total, open] = await Promise.all([
      db.whatsAppConversation.findMany({ where, skip, take: 30, orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }], include: { messages: { orderBy: [{ sentAt: 'desc' }, { id: 'desc' }], take: 1 } } }),
      db.whatsAppConversation.count({ where }), db.whatsAppConversation.count({ where: { ...scope,closed: false } }),
    ]);
    return Response.json({ rows, total, open, sendingConfigured: channelInfo.some(c => c.configured), channels: channelInfo }, { headers });
  } catch (error) { return apiError(error); }
}
