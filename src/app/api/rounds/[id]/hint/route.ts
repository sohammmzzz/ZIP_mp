import { NextResponse } from 'next/server';
import { nextHint } from '@/games/path/engine';
import { adminDb } from '@/server/match/admin';
import { errorResponse, readJson, throwRpcError } from '@/server/auth/errors';
import { requireUserApi } from '@/server/auth/requireUser';
import { loadLevel, loadMemberRound } from '@/server/match/levels';
import { idParam } from '@/server/match/params';
import { hintSchema } from '@/server/match/schemas';
import type { HintResponse } from '@/games/path/match/types';

/**
 * POST /api/rounds/[id]/hint { path } → { truncateTo, next, hintsUsed }
 * Counts a hint (record_hint; only while the round is live and you're still solving; each hint
 * adds HINT_PENALTY_SECONDS at finish) and returns the next step from the stored solution.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { supabase, user } = await requireUserApi();
    const id = await idParam(params, 'round');
    const { path } = hintSchema.parse(await readJson(request));
    const round = await loadMemberRound(supabase, id);
    const level = await loadLevel(round.level_id, true);

    const { data, error } = await adminDb().rpc('record_hint', { p_round_id: id, p_user_id: user.id });
    if (error) throwRpcError(error);

    const step = nextHint(level.puzzle, level.solution ?? [], path);
    const res: HintResponse = { truncateTo: step.truncateTo, next: step.next, hintsUsed: Number(data) };
    return NextResponse.json(res);
  } catch (err) {
    return errorResponse(err);
  }
}
