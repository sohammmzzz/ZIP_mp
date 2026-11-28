import { NextResponse } from 'next/server';
import { adminDb } from '@/server/match/admin';
import { errorResponse, readJson, throwRpcError } from '@/server/auth/errors';
import { requireUserApi } from '@/server/auth/requireUser';
import { createMatchSchema } from '@/server/match/schemas';
import type { CreateMatchResponse } from '@/games/path/match/types';

function appUrl(request: Request): string {
  return process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, '') || new URL(request.url).origin;
}

/** How many active levels fit these settings (to warn when puzzles will repeat, PLAN §2.6). */
async function levelNotice(gridSize: number, difficulty: string, totalRounds: number): Promise<string | null> {
  try {
    let q = adminDb().from('levels').select('id', { count: 'exact', head: true }).eq('status', 'active').eq('size', gridSize);
    if (difficulty !== 'mix') q = q.eq('difficulty', difficulty);
    const { count, error } = await q;
    if (error || count == null) return null;
    if (count === 0) return 'no puzzles for these settings yet, a nearby difficulty will be used';
    if (count < totalRounds) return `only ${count} puzzles fit these settings, so some will repeat`;
    return null;
  } catch {
    return null;
  }
}

/**
 * POST /api/matches { gridSize: 6|7, difficulty: easy|medium|hard|mix, totalRounds: 2..99 }
 * → { matchId, url, notice }. The opponent is your current partner; they get an in-app invite
 * through Postgres Changes (InviteToaster). Invites expire after 15 minutes.
 */
export async function POST(request: Request) {
  try {
    const { supabase } = await requireUserApi();
    const body = createMatchSchema.parse(await readJson(request));
    const { data, error } = await supabase.rpc('create_match', {
      p_grid_size: body.gridSize,
      p_difficulty: body.difficulty,
      p_total_rounds: body.totalRounds,
    });
    if (error) throwRpcError(error);
    const matchId = data as string;
    const res: CreateMatchResponse = {
      matchId,
      url: `${appUrl(request)}/games/path/match/${matchId}`,
      notice: await levelNotice(body.gridSize, body.difficulty, body.totalRounds),
    };
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
