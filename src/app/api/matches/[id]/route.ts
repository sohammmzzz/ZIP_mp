import { NextResponse } from 'next/server';
import { errorResponse } from '@/server/auth/errors';
import { requireUserApi } from '@/server/auth/requireUser';
import { idParam, noStore } from '@/server/match/params';
import { buildSnapshot } from '@/server/match/snapshot';

/**
 * GET /api/matches/[id] → MatchSnapshot (src/games/path/match/types.ts):
 * { serverNow, me, partner, match, rounds[] (own + partner results), current (puzzle without
 * solution, only from starts_at − 300ms), config }. Resolves an overdue round first.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { supabase, user } = await requireUserApi();
    const id = await idParam(params, 'race');
    const snap = await buildSnapshot(supabase, user.id, id);
    return NextResponse.json(snap, { headers: noStore });
  } catch (err) {
    return errorResponse(err);
  }
}
