import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getAdminDb } from '@/server/levels/admin-store';
import { runTick } from '@/server/scheduler/tick';

/**
 * Scheduler ticker (PLAN §6.1). Target of the Vercel Schedules `path` entry in vercel.json and of
 * scripts/tick-local.ts. Requires `Authorization: Bearer ${CRON_SECRET}`.
 *
 * Route handlers are dynamic by default and Cache Components forbids `runtime`/`dynamic` segment
 * exports (Node.js is the only runtime), so only maxDuration is set here.
 */
export const maxDuration = 300;

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = request.headers.get('authorization') ?? '';
  const want = `Bearer ${secret}`;
  const a = Buffer.from(got);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function handle(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  try {
    const trigger = request.headers.get('user-agent')?.includes('vercel') ? 'vercel' : (new URL(request.url).searchParams.get('trigger') ?? 'http');
    const summary = await runTick({ db: getAdminDb(), trigger });
    return NextResponse.json(summary, { status: summary.ok ? 200 : 500, headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    console.error('[tick] failed', e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
