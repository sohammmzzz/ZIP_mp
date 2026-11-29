import type { Puzzle, Solution } from './types';
import { completeFrom } from './solver';
import { validatePartial } from './validate';

/** Per-solver-call node budget for hints (a 7x7 completion normally needs a few hundred nodes). */
export const HINT_SOLVER_BUDGET = 300_000;

function storedHint(solution: Solution, path: readonly number[]): { truncateTo: number; next: number } {
  let i = 0;
  const n = Math.min(path.length, solution.length);
  while (i < n && path[i] === solution[i]) i++;
  return { truncateTo: i, next: i < solution.length ? solution[i] : -1 };
}

/**
 * Hint: keep `path[0..truncateTo)`, then step into `next`. It follows the PLAYER'S line, not one
 * hard-coded answer: levels can have several valid solutions (see validate.ts), so
 *  - if the whole current line can still be completed, keep all of it and add the next cell of a
 *    completion (the stored solution when the line agrees with it, else one found by the solver);
 *  - otherwise keep the longest start of the line that can still be completed (binary search:
 *    completability of prefixes is monotonic) and step into a completion from there;
 *  - empty line (or wrong first cell): truncateTo = 0, next = checkpoint 1;
 *  - line already a full solution: truncateTo = path.length, next = -1.
 * If the solver runs out of budget, it falls back to the stored solution's prefix.
 */
export function nextHint(
  puzzle: Puzzle,
  solution: Solution,
  path: readonly number[],
): { truncateTo: number; next: number } {
  const N = puzzle.size * puzzle.size;
  if (path.length === 0 || path[0] !== puzzle.checkpoints[0]) return { truncateTo: 0, next: puzzle.checkpoints[0] };
  const legal = validatePartial(puzzle, path).ok;
  if (legal && path.length === N) return { truncateTo: N, next: -1 };

  // Fast path: the line is a prefix of the stored solution.
  const stored = storedHint(solution, path);
  if (stored.truncateTo === path.length && solution.length === N) return stored;

  if (legal) {
    const full = completeFrom(puzzle, path, HINT_SOLVER_BUDGET);
    if (full) return { truncateTo: path.length, next: full[path.length] };
  }

  // Longest completable prefix: [1, hi]. Length 1 (just checkpoint 1) is completable for a valid level.
  let lo = 1;
  let hi = path.length - 1;
  let best: Solution | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const prefix = path.slice(0, mid);
    const sol = validatePartial(puzzle, prefix).ok ? completeFrom(puzzle, prefix, HINT_SOLVER_BUDGET) : null;
    if (sol) {
      best = sol;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (best && hi >= 1) return { truncateTo: hi, next: best[hi] };
  return stored;
}
