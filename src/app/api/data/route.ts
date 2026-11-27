// Live /api/data endpoint backed by Google Sheets.
// Short server-side cache so many polling clients don't hammer the Sheets API.
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getData } from '@/lib/sheets';
import { verifySession, SESSION_COOKIE } from '@/lib/auth';
import type { DashboardData } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const CACHE_MS = Number(process.env.CACHE_MS || 8000);
// Cached per date-window, so switching ranges doesn't re-hit the Sheets API
// (the raw rows are memoised in sheets.ts and just recomputed per window).
const cache = new Map<string, { data: DashboardData; ts: number }>();
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: Request) {
  // Defense in depth: require a valid session even if the proxy is bypassed.
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = token ? await verifySession(token) : null;
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const { searchParams } = new URL(req.url);
    const from = searchParams.get('from') || '';
    const to = searchParams.get('to') || '';
    // Only accept a well-formed window; anything else = all time.
    const range = ISO.test(from) && ISO.test(to) && from <= to ? { from, to } : null;
    const key = range ? `${range.from}|${range.to}` : 'all';

    const now = Date.now();
    const hit = cache.get(key);
    if (hit && now - hit.ts < CACHE_MS) {
      return NextResponse.json({ ...hit.data, cached: true });
    }
    const data = await getData(range);
    cache.set(key, { data, ts: now });

    // Permission filtering — admins see everything
    const perms = Array.isArray(session.permissions) ? session.permissions : [];
    if (!session.isAdmin && (!perms.includes('warm') || !perms.includes('cold'))) {
      const filtered = { ...data };
      if (!perms.includes('warm')) {
        filtered.warm = { ...filtered.warm, leads: [], trend: [], bySource: [], byStatus: [], byQualification: [], byActiveChannel: [], byService: [], byCountry: [], byEmailOpen: [] };
      }
      if (!perms.includes('cold')) {
        const empty = { ...data.scrapers.api, leads: [], trend: [] };
        filtered.scrapers = { api: empty, gmap: { ...data.scrapers.gmap, leads: [], trend: [] } };
      }
      return NextResponse.json(filtered);
    }

    return NextResponse.json(data);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error('[/api/data] error:', msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
