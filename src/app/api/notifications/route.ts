import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authenticate, apiError } from '@/lib/api';

import { notificationFeed } from '@/modules/notification-feed';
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
    const feed = await notificationFeed(auth.actor, mode, since, after);
    return NextResponse.json(feed, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return apiError(error); }
}
