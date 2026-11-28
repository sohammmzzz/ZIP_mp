import { NextResponse } from 'next/server';
import type { SetReadyResult } from '@/lib/db/types';
import { errorResponse, throwRpcError } from '@/server/auth/errors';
import { requireUserApi } from '@/server/auth/requireUser';
import { idParam } from '@/server/match/params';
import { startRound } from '@/server/match/rounds';
import type { ReadyResponse } from '@/games/path/match/types';

/**
 * POST /api/matches/[id]/ready → { status, currentRound, bothReady, round }
 * Marks the caller ready (lobby, or between rounds). When both are ready, starts the next round
 * via start_round (service role): starts_at = db now + countdown (3s + buffer), deadline = + cap.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { supabase } = await requireUserApi();
    const id = await idParam(params, 'race');
    const { data, error } = await supabase.rpc('set_ready', { p_match_id: id });
    if (error) throwRpcError(error);
    const ready = data as SetReadyResult;

    const res: ReadyResponse = {
      status: ready.status,
      currentRound: ready.current_round,
      bothReady: ready.both_ready,
      round: null,
    };
    if (ready.both_ready) {
      const round = await startRound(id, ready.current_round + 1);
      res.status = 'active';
      res.currentRound = round.round_number;
      res.round = {
        id: round.id,
        number: round.round_number,
        startsAt: Date.parse(round.starts_at),
        deadlineAt: Date.parse(round.deadline_at),
      };
    }
    return NextResponse.json(res);
  } catch (err) {
    return errorResponse(err);
  }
}
