import type { Difficulty, LevelMetrics, Puzzle, Solution, Wall } from '../types';
import { allEdges, pathEdgeSet, wallKey } from '../grid';
import { makeUnique } from '../repair';
import { bandRange, rate } from '../rater';
import { randomHamiltonianPath } from './backbite';
import type { Rng } from './rng';
import { randRange, shuffle } from './rng';

/**
 * Picks `count` checkpoint cells from `solution` (always the first and last cell), spread along the
 * path with jitter. Returned in path order (checkpoints[0] = start).
 */
export function placeCheckpoints(solution: Solution, count: number, rng: Rng): number[] {
  const n = solution.length;
  const k = Math.max(2, Math.min(n, Math.floor(count)));
  if (k >= n) return solution.slice();
  const chosen = new Set<number>([0, n - 1]);
  const interior = k - 2;
  const seg = (n - 1) / (interior + 1);
  for (let i = 1; i <= interior; i++) {
    const centre = i * seg;
    const jitter = (rng() - 0.5) * seg * 0.8;
    let p = Math.round(centre + jitter);
    p = Math.max(1, Math.min(n - 2, p));
    // resolve collisions by probing outward
    let off = 0;
    while (chosen.has(p)) {
      off++;
      const a = p + off;
      const b = p - off;
      if (a <= n - 2 && !chosen.has(a)) {
        p = a;
        break;
      }
      if (b >= 1 && !chosen.has(b)) {
        p = b;
        break;
      }
    }
    chosen.add(p);
  }
  return [...chosen].sort((a, b) => a - b).map((i) => solution[i]);
}

export interface DifficultyParams {
  checkpoints: [number, number];
  /** random walls placed before repair */
  initialWalls: [number, number];
  /** cap on total walls; past it repair promotes checkpoints */
  maxTotalWalls: number;
}

const BASE: Record<
  Difficulty,
  { cp6: [number, number]; cp7: [number, number]; init: [number, number]; maxWalls6: number; maxWalls7: number }
> = {
  easy: { cp6: [10, 12], cp7: [12, 14], init: [0, 2], maxWalls6: 4, maxWalls7: 6 },
  medium: { cp6: [7, 9], cp7: [9, 11], init: [2, 5], maxWalls6: 10, maxWalls7: 10 },
  hard: { cp6: [5, 7], cp7: [6, 8], init: [2, 6], maxWalls6: 14, maxWalls7: 14 },
};

export function difficultyParams(size: number, difficulty: Difficulty): DifficultyParams {
  const b = BASE[difficulty];
  let cp: [number, number];
  if (size === 6) cp = b.cp6;
  else if (size === 7) cp = b.cp7;
  else {
    const f = (size * size) / 36;
    cp = [Math.max(2, Math.round(b.cp6[0] * f)), Math.max(2, Math.round(b.cp6[1] * f))];
  }
  const wf = size <= 7 ? 1 : (size * size) / 49;
  return {
    checkpoints: cp,
    initialWalls: [Math.round(b.init[0] * wf), Math.round(b.init[1] * wf)],
    maxTotalWalls: Math.round(
      (size === 6 ? b.maxWalls6 : b.maxWalls7) * Math.max(wf, size < 6 ? (size * size) / 36 : 1),
    ),
  };
}

export interface GenerateOptions {
  /** Max attempts before returning the closest-band candidate. Default 40. */
  maxAttempts?: number;
}

export interface GeneratedLevel {
  puzzle: Puzzle;
  solution: Solution;
  metrics: LevelMetrics;
}

function bandDistance(score: number, band: Difficulty): number {
  const [lo, hi] = bandRange(band);
  if (score < lo) return lo - score;
  if (score >= hi) return score - hi + 1;
  return 0;
}

/** One candidate: random path -> checkpoints -> random walls -> makeUnique. Returns null on failure. */
export function generateCandidate(size: number, difficulty: Difficulty, rng: Rng): { puzzle: Puzzle; solution: Solution } | null {
  const params = difficultyParams(size, difficulty);
  const solution = randomHamiltonianPath(size, rng);
  const cpCount = randRange(rng, params.checkpoints[0], params.checkpoints[1]);
  const checkpoints = placeCheckpoints(solution, cpCount, rng);
  const used = pathEdgeSet(solution);
  const unused = shuffle(
    rng,
    allEdges(size).filter((e) => !used.has(wallKey(e[0], e[1]))),
  );
  const nWalls = randRange(rng, params.initialWalls[0], params.initialWalls[1]);
  const walls: Wall[] = unused.slice(0, nWalls).map((e) => [e[0], e[1]] as Wall);
  const base: Puzzle = { size, checkpoints, walls };
  const res = makeUnique(base, solution, { maxTotalWalls: params.maxTotalWalls, maxSteps: 64 });
  if (!res.ok) return null;
  const puzzle: Puzzle = {
    size,
    checkpoints: res.puzzle.checkpoints,
    walls: res.puzzle.walls.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]),
  };
  return { puzzle, solution };
}

/**
 * Algorithmic level generator. Retries until the rater's band equals `difficulty` (at most
 * `maxAttempts`), else returns the candidate whose score is closest to the band.
 * Always returns a uniquely solvable puzzle (proven by the solver).
 */
export function generateLevel(size: number, difficulty: Difficulty, rng: Rng, opts: GenerateOptions = {}): GeneratedLevel {
  const maxAttempts = opts.maxAttempts ?? 40;
  let best: GeneratedLevel | null = null;
  let bestDist = Infinity;
  for (let attempt = 0; attempt < maxAttempts || !best; attempt++) {
    const cand = generateCandidate(size, difficulty, rng);
    if (!cand) continue;
    const metrics = rate(cand.puzzle, cand.solution);
    const dist = bandDistance(metrics.score, difficulty);
    if (dist < bestDist) {
      best = { ...cand, metrics };
      bestDist = dist;
      if (dist === 0) break;
    }
    if (attempt > maxAttempts * 4) break; // pathological safety valve
  }
  if (!best) {
    // Extremely unlikely: fall back to "every cell is a checkpoint" on a random path (trivially unique).
    const solution = randomHamiltonianPath(size, rng);
    const puzzle: Puzzle = { size, checkpoints: solution.slice(), walls: [] };
    return { puzzle, solution, metrics: rate(puzzle, solution) };
  }
  return best;
}
