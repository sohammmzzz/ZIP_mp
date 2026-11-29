import type { Puzzle } from '../../../src/games/path/engine';
import { neighbors, wallKey } from '../../../src/games/path/engine';

/**
 * Brute-force enumerator: only the rules themselves (adjacency, walls, no revisit, checkpoint order,
 * cover every cell). Free end: the path may continue past the last checkpoint.
 */
export function bruteCount(p: Puzzle, cap = 1_000_000): number {
  const N = p.size * p.size;
  const ws = new Set(p.walls.map((w) => wallKey(w[0], w[1])));
  const cpIdx = new Map<number, number>();
  p.checkpoints.forEach((c, i) => cpIdx.set(c, i));
  const K = p.checkpoints.length;
  const visited = new Uint8Array(N);
  let count = 0;
  const go = (cur: number, depth: number, k: number) => {
    if (count >= cap) return;
    if (depth === N) {
      if (k === K) count++;
      return;
    }
    for (const v of neighbors(p.size, cur)) {
      if (visited[v] || ws.has(wallKey(cur, v))) continue;
      const ci = cpIdx.get(v);
      if (ci !== undefined && ci !== k) continue;
      visited[v] = 1;
      go(v, depth + 1, ci !== undefined ? k + 1 : k);
      visited[v] = 0;
    }
  };
  visited[p.checkpoints[0]] = 1;
  go(p.checkpoints[0], 1, 1);
  return count;
}
