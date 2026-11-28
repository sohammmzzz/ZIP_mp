import 'server-only';
import type { Level } from '@/games/path/engine';
import type { LevelRow } from '@/lib/db/types';
import { getAdminDb } from '@/server/levels/admin-store';
import { pickLevelId, pickMany, type PlayLite } from './pick';

type Db = ReturnType<typeof getAdminDb>;
type Bucket = { size: 6 | 7; difficulty: 'easy' | 'medium' | 'hard' };

const LEVEL_COLS = 'id, code, size, difficulty, puzzle, solution';
type LevelCols = Pick<LevelRow, 'id' | 'code' | 'size' | 'difficulty' | 'puzzle' | 'solution'>;

/** DB row → engine Level WITH solution (solo only; races never use this). */
export function toSoloLevel(r: LevelCols): Level {
  return {
    id: r.id,
    code: r.code,
    size: r.size,
    difficulty: r.difficulty,
    puzzle: {
      size: r.puzzle.size ?? r.size,
      checkpoints: r.puzzle.checkpoints,
      walls: (r.puzzle.walls ?? []).map(([a, b]) => (a < b ? [a, b] : [b, a]) as [number, number]),
    },
    solution: r.solution,
  };
}

async function activeIds(db: Db, b: Bucket): Promise<string[]> {
  const { data, error } = await db
    .from('levels')
    .select('id')
    .eq('status', 'active')
    .eq('size', b.size)
    .eq('difficulty', b.difficulty)
    .order('created_at', { ascending: false })
    .limit(2000);
  if (error) throw new Error(`levels: ${error.message}`);
  return (data ?? []).map((r: { id: string }) => r.id);
}

async function playsFor(db: Db, userId: string, ids: string[]): Promise<PlayLite[]> {
  if (!ids.length) return [];
  const out: PlayLite[] = [];
  // chunk to keep the URL short
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await db
      .from('level_plays')
      .select('level_id, played_at')
      .eq('user_id', userId)
      .in('level_id', ids.slice(i, i + 150));
    if (error) throw new Error(`level_plays: ${error.message}`);
    for (const r of (data ?? []) as Array<{ level_id: string; played_at: string }>) out.push({ levelId: r.level_id, playedAt: r.played_at });
  }
  return out;
}

export async function fetchLevels(db: Db, ids: string[]): Promise<Level[]> {
  if (!ids.length) return [];
  const { data, error } = await db.from('levels').select(LEVEL_COLS).in('id', ids);
  if (error) throw new Error(`levels: ${error.message}`);
  const byId = new Map(((data ?? []) as LevelCols[]).map((r) => [r.id, toSoloLevel(r)]));
  return ids.map((id) => byId.get(id)).filter((l): l is Level => !!l);
}

/**
 * Pick one solo level. Logged in: unseen first (via level_plays), else least recently played.
 * Logged out: random, avoiding the ids the browser says it has seen.
 */
export async function pickSoloLevel(b: Bucket, opts: { userId: string | null; exclude: string[]; seen: string[] }): Promise<{ level: Level; reason: string } | null> {
  const db = getAdminDb();
  const ids = await activeIds(db, b);
  if (!ids.length) return null;
  const plays: PlayLite[] = opts.userId
    ? await playsFor(db, opts.userId, ids)
    : opts.seen.map((id, i) => ({ levelId: id, playedAt: new Date(i).toISOString() })); // order = seen order
  const pick = pickLevelId(ids, plays, opts.exclude);
  if (!pick) return null;
  const [level] = await fetchLevels(db, [pick.id]);
  return level ? { level, reason: pick.reason } : null;
}

/** Offline pack: `perBucket` levels for each requested bucket. */
export async function buildPack(buckets: Bucket[], perBucket: number, opts: { userId: string | null; seen: string[] }): Promise<Level[]> {
  const db = getAdminDb();
  const chosen: string[] = [];
  for (const b of buckets) {
    const ids = await activeIds(db, b);
    const plays: PlayLite[] = opts.userId
      ? await playsFor(db, opts.userId, ids)
      : opts.seen.map((id, i) => ({ levelId: id, playedAt: new Date(i).toISOString() }));
    chosen.push(...pickMany(ids, plays, perBucket));
  }
  return fetchLevels(db, chosen);
}

/** Level lookup for validating a submitted run. */
export async function getLevelForRun(id: string): Promise<Level | null> {
  const db = getAdminDb();
  const { data, error } = await db.from('levels').select(LEVEL_COLS).eq('id', id).maybeSingle<LevelCols>();
  if (error) throw new Error(`levels: ${error.message}`);
  return data ? toSoloLevel(data) : null;
}
