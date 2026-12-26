import { NextResponse } from 'next/server';
import { authenticate, apiError } from '@/lib/api';
import { searchQuery } from '@/modules/search';
import { globalSearch } from '@/modules/search-server';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await authenticate(request);
  if (auth.denied) return auth.denied;
  try {
    const q = searchQuery(new URL(request.url).searchParams.get('q'));
    if (q.length < 2) return NextResponse.json({ q, results: [] }, { headers: { 'Cache-Control': 'no-store' } });
    const results = await globalSearch(q, auth.actor);
    return NextResponse.json({ q, results }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return apiError(error); }
}
