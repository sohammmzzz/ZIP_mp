import { NextResponse } from 'next/server';
import { errorResponse } from '@/server/auth/errors';
import { requireUserApi } from '@/server/auth/requireUser';
import { matchConfig } from '@/server/match/config';
import { loadLevel, loadMemberRound } from '@/server/match/levels';
import { idParam, noStore } from '@/server/match/params';
import type { PuzzleResponse } from '@/games/path/match/types';

/**
 * GET /api/rounds/[id]/puzzle → { roundId, levelCode, puzzle (no solution), startsAt, serverNow }
 * 425 Too Early before starts_at − 300ms (body includes startsAt + serverNow to retry on time).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { supabase } = await requireUserApi();
    const id = await idParam(params, 'round');
    const round = await loadMemberRound(supabase, id);
    const startsAt = Date.parse(round.starts_at);
    const now = Date.now();
    if (now < startsAt - matchConfig.puzzleLeadMs) {
      return NextResponse.json(
        { error: 'not yet, the countdown is still running', code: 'too_early', startsAt, serverNow: now },
        { status: 425, headers: noStore },
      );
    }
    const level = await loadLevel(round.level_id, false);
    const res: PuzzleResponse = { roundId: round.id, levelCode: level.code, puzzle: level.puzzle, startsAt, serverNow: Date.now() };
    return NextResponse.json(res, { headers: noStore });
  } catch (err) {
    return errorResponse(err);
  }
}
