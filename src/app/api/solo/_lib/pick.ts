/** Pure level-picking logic for solo play (unit-tested in tests/unit/portal/pick.test.ts). */

export interface PlayLite {
  levelId: string;
  playedAt: string;
}

/**
 * Choose a level id from `candidates` (active levels of one size/difficulty):
 *   1. a random level never played (not in `plays`) and not in `exclude`;
 *   2. else the least recently played one not in `exclude`;
 *   3. else (everything excluded) the least recently played overall.
 * Returns `{ id, reason }` or null when there are no candidates.
 */
export function pickLevelId(
  candidates: string[],
  plays: PlayLite[],
  exclude: Iterable<string> = [],
  rng: () => number = Math.random,
): { id: string; reason: 'unseen' | 'least_recent' } | null {
  if (!candidates.length) return null;
  const ex = new Set(exclude);
  const played = new Map<string, number>();
  for (const p of plays) {
    const t = Date.parse(p.playedAt);
    played.set(p.levelId, Number.isFinite(t) ? t : 0);
  }

  const unseen = candidates.filter((id) => !played.has(id) && !ex.has(id));
  if (unseen.length) return { id: unseen[Math.floor(rng() * unseen.length)]!, reason: 'unseen' };

  const byOldest = (ids: string[]) => [...ids].sort((a, b) => (played.get(a) ?? 0) - (played.get(b) ?? 0));
  const allowed = candidates.filter((id) => !ex.has(id));
  const pool = allowed.length ? allowed : candidates;
  // Unplayed-but-excluded ids sort first (time 0) only when nothing else is allowed.
  return { id: byOldest(pool)[0]!, reason: 'least_recent' };
}

/** Shuffle-and-take helper for the offline pack (prefers unseen, then oldest). */
export function pickMany(candidates: string[], plays: PlayLite[], n: number, rng: () => number = Math.random): string[] {
  const played = new Map(plays.map((p) => [p.levelId, Date.parse(p.playedAt) || 0]));
  const unseen = candidates.filter((id) => !played.has(id));
  for (let i = unseen.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [unseen[i], unseen[j]] = [unseen[j]!, unseen[i]!];
  }
  const seen = candidates.filter((id) => played.has(id)).sort((a, b) => (played.get(a) ?? 0) - (played.get(b) ?? 0));
  return [...unseen, ...seen].slice(0, n);
}

export const SIZES = [6, 7] as const;
export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;

export function parseSize(v: string | null): 6 | 7 {
  return v === '7' ? 7 : 6;
}
export function parseDifficulty(v: string | null): 'easy' | 'medium' | 'hard' {
  return v === 'medium' || v === 'hard' ? v : 'easy';
}
/** comma-separated uuids → max 200 clean ids */
export function parseIdList(v: string | null, max = 200): string[] {
  if (!v) return [];
  return v
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^[0-9a-f-]{36}$/i.test(s))
    .slice(0, max);
}
