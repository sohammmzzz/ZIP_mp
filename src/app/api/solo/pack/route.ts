import { NextResponse } from 'next/server';
import { errorResponse } from '@/server/auth/errors';
import { getUserOrNull } from '@/server/auth/requireUser';
import { buildPack } from '../_lib/levels';
import { DIFFICULTIES, SIZES, parseIdList } from '../_lib/pick';

const PER_BUCKET_MAX = 12;

/**
 * GET /api/solo/pack[?size=6|7][&n=12][&seen=id,…] → { levels: Level[] (with solutions), generatedAt }
 * The offline pack (PLAN §8.6): `n` levels per difficulty (default 12) for each size (or one size).
 */
export async function GET(request: Request) {
  try {
    const sp = new URL(request.url).searchParams;
    const sizeParam = sp.get('size');
    const sizes = sizeParam === '6' ? [6 as const] : sizeParam === '7' ? [7 as const] : [...SIZES];
    const n = Math.min(PER_BUCKET_MAX, Math.max(1, Number(sp.get('n')) || PER_BUCKET_MAX));
    const ctx = await getUserOrNull();
    const buckets = sizes.flatMap((size) => DIFFICULTIES.map((difficulty) => ({ size, difficulty })));
    const levels = await buildPack(buckets, n, { userId: ctx?.user.id ?? null, seen: parseIdList(sp.get('seen'), 500) });
    return NextResponse.json({ levels, generatedAt: Date.now() }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err) {
    return errorResponse(err);
  }
}
