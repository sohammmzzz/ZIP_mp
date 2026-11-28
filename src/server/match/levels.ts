import 'server-only';
import type { Puzzle } from '@/games/path/engine';
import type { LevelPuzzleJson, LevelRow, MatchRoundRow } from '@/lib/db/types';
import { adminDb } from '@/server/match/admin';
import type { ServerSupabase } from '@/server/auth/session';
import { ApiError } from '@/server/auth/errors';

type LevelCols = Pick<LevelRow, 'id' | 'code' | 'size' | 'puzzle'> & { solution?: number[] };

export function toPuzzle(size: number, json: LevelPuzzleJson): Puzzle {
  return {
    size,
    checkpoints: (json.checkpoints ?? []).map(Number),
    walls: (json.walls ?? []).map((w) => [Number(w[0]), Number(w[1])] as [number, number]),
  };
}

/**
 * The level for a round, read with the service role (players can't read `levels`).
 * `withSolution` only for server-side checks; never send the solution to a race client.
 */
export async function loadLevel(levelId: string, withSolution = false) {
  const admin = adminDb();
  const { data, error } = await admin
    .from('levels')
    .select(withSolution ? 'id, code, size, puzzle, solution' : 'id, code, size, puzzle')
    .eq('id', levelId)
    .maybeSingle<LevelCols>();
  if (error) throw error;
  if (!data) throw new ApiError(404, 'puzzle not found', 'level_not_found');
  return {
    id: data.id,
    code: data.code,
    puzzle: toPuzzle(data.size, data.puzzle),
    solution: withSolution ? (data.solution ?? []).map(Number) : undefined,
  };
}

/** A round the signed-in player belongs to (RLS on match_rounds enforces membership), or 404. */
export async function loadMemberRound(supabase: ServerSupabase, roundId: string): Promise<MatchRoundRow> {
  const { data, error } = await supabase.from('match_rounds').select('*').eq('id', roundId).maybeSingle<MatchRoundRow>();
  if (error) throw error;
  if (!data) throw new ApiError(404, 'round not found', 'round_not_found');
  return data;
}
