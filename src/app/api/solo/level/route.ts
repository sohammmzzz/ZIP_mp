import { NextResponse } from 'next/server';
import { errorResponse, jsonError } from '@/server/auth/errors';
import { getUserOrNull } from '@/server/auth/requireUser';
import { pickSoloLevel } from '../_lib/levels';
import { parseDifficulty, parseIdList, parseSize } from '../_lib/pick';

/**
 * GET /api/solo/level?size=6|7&d=easy|medium|hard[&exclude=id,id][&seen=id,id]
 * → { level: Level (WITH solution, solo only), reason: 'unseen' | 'least_recent' }
 * Logged in: unseen levels first (level_plays), then least recently played.
 * Logged out: random active level avoiding `seen` (the browser keeps that list in localStorage).
 */
export async function GET(request: Request) {
  try {
    const sp = new URL(request.url).searchParams;
    const size = parseSize(sp.get('size'));
    const difficulty = parseDifficulty(sp.get('d'));
    const ctx = await getUserOrNull();
    const picked = await pickSoloLevel(
      { size, difficulty },
      { userId: ctx?.user.id ?? null, exclude: parseIdList(sp.get('exclude'), 20), seen: parseIdList(sp.get('seen')) },
    );
    if (!picked) return jsonError(404, 'no puzzles of that kind yet. try another size or level?', 'no_levels');
    return NextResponse.json(
      { level: picked.level, reason: picked.reason },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (err) {
    return errorResponse(err);
  }
}
