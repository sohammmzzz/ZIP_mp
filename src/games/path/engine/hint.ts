import type { Puzzle, Solution } from './types';

/**
 * Hint: keep `path[0..truncateTo)` (the longest prefix that matches the solution), then step into `next`.
 *  - empty path (or wrong first cell): truncateTo = 0, next = solution[0] (checkpoint 1);
 *  - path already equal to the full solution: truncateTo = solution.length, next = -1.
 * The puzzle is unused today (unique puzzles have one solution) but kept for API stability.
 */
export function nextHint(
  puzzle: Puzzle,
  solution: Solution,
  path: readonly number[],
): { truncateTo: number; next: number } {
  void puzzle;
  let i = 0;
  const n = Math.min(path.length, solution.length);
  while (i < n && path[i] === solution[i]) i++;
  return { truncateTo: i, next: i < solution.length ? solution[i] : -1 };
}
