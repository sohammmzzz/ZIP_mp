import { NextResponse } from 'next/server';
import { validateSolution } from '@/games/path/engine';
import type { RecordFinishResult } from '@/lib/db/types';
import { adminDb } from '@/server/match/admin';
import { errorResponse, jsonError, readJson, throwRpcError } from '@/server/auth/errors';
import { requireUserApi } from '@/server/auth/requireUser';
import { matchConfig } from '@/server/match/config';
import { loadLevel, loadMemberRound } from '@/server/match/levels';
import { idParam } from '@/server/match/params';
import { finishSchema } from '@/server/match/schemas';
import type { FinishResponse } from '@/games/path/match/types';

/**
 * POST /api/rounds/[id]/finish { path: number[], backtracks } → FinishResponse
 * The path is checked server-side against the stored puzzle (any valid full path counts; levels
 * are unique anyway). Invalid / tampered paths → 422. Then record_finish stamps the DB clock and
 * adds HINT_PENALTY_SECONDS per hint; if nobody is still solving, the round resolves in the same
 * transaction (round_resolved: true).
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { supabase, user } = await requireUserApi();
    const id = await idParam(params, 'round');
    const { path, backtracks } = finishSchema.parse(await readJson(request));
    const round = await loadMemberRound(supabase, id);

    const level = await loadLevel(round.level_id, false);
    const check = validateSolution(level.puzzle, path);
    if (!check.ok) {
      return jsonError(422, "that line doesn't check out, keep going", 'invalid_path');
    }

    const { data, error } = await adminDb().rpc('record_finish', {
      p_round_id: id,
      p_user_id: user.id,
      p_hint_penalty_seconds: matchConfig.hintPenaltySeconds,
      p_backtracks: backtracks,
    });
    if (error) throwRpcError(error);
    const r = data as RecordFinishResult;
    const res: FinishResponse = {
      status: r.status,
      timeMs: r.time_ms,
      rawTimeMs: r.raw_time_ms,
      hintsUsed: r.hints_used,
      already: r.already,
      roundResolved: r.round_resolved,
    };
    return NextResponse.json(res);
  } catch (err) {
    return errorResponse(err);
  }
}
