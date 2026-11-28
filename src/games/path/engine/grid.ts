import type { Puzzle, Wall } from './types';

export const MIN_SIZE = 3;
export const MAX_SIZE = 9;

/** Orthogonal in-bounds neighbours of `idx`, in the order up, left, right, down. */
export function neighbors(size: number, idx: number): number[] {
  const r = Math.floor(idx / size);
  const c = idx - r * size;
  const out: number[] = [];
  if (r > 0) out.push(idx - size);
  if (c > 0) out.push(idx - 1);
  if (c < size - 1) out.push(idx + 1);
  if (r < size - 1) out.push(idx + size);
  return out;
}

/** "a-b" with a < b. */
export function wallKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

export function normWall(a: number, b: number): Wall {
  return a < b ? [a, b] : [b, a];
}

export function inBounds(size: number, idx: number): boolean {
  return Number.isInteger(idx) && idx >= 0 && idx < size * size;
}

export function isAdjacent(size: number, a: number, b: number): boolean {
  if (!inBounds(size, a) || !inBounds(size, b)) return false;
  const ra = Math.floor(a / size);
  const rb = Math.floor(b / size);
  const ca = a - ra * size;
  const cb = b - rb * size;
  return Math.abs(ra - rb) + Math.abs(ca - cb) === 1;
}

export function hasWall(puzzle: Puzzle, a: number, b: number): boolean {
  const lo = a < b ? a : b;
  const hi = a < b ? b : a;
  for (const w of puzzle.walls) {
    const x = w[0] < w[1] ? w[0] : w[1];
    const y = w[0] < w[1] ? w[1] : w[0];
    if (x === lo && y === hi) return true;
  }
  return false;
}

/** Set of wall keys for O(1) lookups. */
export function wallSet(puzzle: Puzzle): Set<string> {
  const s = new Set<string>();
  for (const w of puzzle.walls) s.add(wallKey(w[0], w[1]));
  return s;
}

/**
 * Open (wall-free) neighbour lists for every cell. Index `c` gives the cells reachable from `c`
 * in one step.
 */
export function openAdjacency(puzzle: Puzzle): number[][] {
  const { size } = puzzle;
  const ws = wallSet(puzzle);
  const out: number[][] = [];
  for (let c = 0; c < size * size; c++) {
    out.push(neighbors(size, c).filter((d) => !ws.has(wallKey(c, d))));
  }
  return out;
}

/** All orthogonal edges of the grid as normalised pairs. */
export function allEdges(size: number): Wall[] {
  const out: Wall[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const i = r * size + c;
      if (c < size - 1) out.push([i, i + 1]);
      if (r < size - 1) out.push([i, i + size]);
    }
  }
  return out;
}

/** Edge keys used by a path. */
export function pathEdgeSet(path: readonly number[]): Set<string> {
  const s = new Set<string>();
  for (let i = 1; i < path.length; i++) s.add(wallKey(path[i - 1], path[i]));
  return s;
}

/** Returns a copy with walls normalised (a<b), deduplicated and sorted. Checkpoints are copied as-is. */
export function normalizePuzzle(puzzle: Puzzle): Puzzle {
  const seen = new Set<string>();
  const walls: Wall[] = [];
  for (const w of puzzle.walls) {
    const nw = normWall(w[0], w[1]);
    const k = `${nw[0]}-${nw[1]}`;
    if (seen.has(k)) continue;
    seen.add(k);
    walls.push(nw);
  }
  walls.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  return { size: puzzle.size, checkpoints: puzzle.checkpoints.slice(), walls };
}

export function clonePuzzle(puzzle: Puzzle): Puzzle {
  return {
    size: puzzle.size,
    checkpoints: puzzle.checkpoints.slice(),
    walls: puzzle.walls.map((w) => [w[0], w[1]] as Wall),
  };
}

/** Number of direction changes along a path. */
export function countTurns(path: readonly number[]): number {
  let turns = 0;
  for (let i = 2; i < path.length; i++) {
    if (path[i] - path[i - 1] !== path[i - 1] - path[i - 2]) turns++;
  }
  return turns;
}
