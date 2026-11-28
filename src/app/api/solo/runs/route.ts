import { NextResponse } from 'next/server';
import { z } from 'zod';
import { validateSolution } from '@/games/path/engine';
import { ApiError, errorResponse, readJson } from '@/server/auth/errors';
import { requireUserApi } from '@/server/auth/requireUser';
import { getLevelForRun } from '../_lib/levels';

const DAY = 86_400_000;

const runSchema = z.object({
  levelId: z.string().uuid('that puzzle id looks wrong'),
  timeMs: z.number().int().min(0).max(DAY),
  backtracks: z.number().int().min(0).max(100_000).default(0),
  hintsUsed: z.number().int().min(0).max(100).default(0),
  /** optional full path: if present it must be a valid solution */
  path: z.array(z.number().int().min(0).max(80)).max(81).optional(),
  /** when the run happened (offline queue); clamped to the last 30 days */
  playedAt: z.number().int().optional(),
});

/**
 * POST /api/solo/runs { levelId, timeMs, backtracks, hintsUsed, path?, playedAt? }
 * → { ok: true, id, bestMs } — saves a solo_runs row and marks the level played (level_plays).
 * Logged-in players only (logged-out bests live in localStorage).
 */
export async function POST(request: Request) {
  try {
    const { supabase, user } = await requireUserApi();
    const body = runSchema.parse(await readJson(request));

    const level = await getLevelForRun(body.levelId);
    if (!level) throw new ApiError(404, 'that puzzle has gone missing', 'level_not_found');
    if (body.path) {
      const v = validateSolution(level.puzzle, body.path);
      if (!v.ok) throw new ApiError(422, "that path doesn't quite solve the puzzle", 'invalid_path');
    }

    const now = Date.now();
    const at = body.playedAt && body.playedAt <= now && body.playedAt > now - 30 * DAY ? new Date(body.playedAt) : new Date(now);

    const { data: run, error } = await supabase
      .from('solo_runs')
      .insert({
        user_id: user.id,
        level_id: level.id,
        time_ms: body.timeMs,
        backtracks: body.backtracks,
        hints_used: body.hintsUsed,
        created_at: at.toISOString(),
      })
      .select('id')
      .single<{ id: number }>();
    if (error) throw new Error(`solo_runs: ${error.message}`);

    const { error: playErr } = await supabase
      .from('level_plays')
      .upsert({ user_id: user.id, level_id: level.id, context: 'solo', played_at: at.toISOString() }, { onConflict: 'user_id,level_id' });
    if (playErr) console.error('[solo/runs] level_plays', playErr.message);

    return NextResponse.json({ ok: true, id: run?.id ?? null });
  } catch (err) {
    return errorResponse(err);
  }
}
