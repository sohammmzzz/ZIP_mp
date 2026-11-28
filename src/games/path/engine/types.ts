/**
 * SHARED CONTRACT for the "path" game (display name "Zip").
 * Every agent codes against these types. Do not change shapes without the orchestrator.
 *
 * Coordinates: cells are indexed `idx = row * size + col`, row 0 = top, col 0 = left.
 */

export type Difficulty = 'easy' | 'medium' | 'hard';
export type GridSize = 6 | 7;

/** A wall blocks movement between two orthogonally adjacent cells. Normalised so a < b. */
export type Wall = [a: number, b: number];

/** The public puzzle (safe to send to clients during a race). */
export interface Puzzle {
  size: number;            // 6 or 7 in production; engine supports 3..9 for tests
  /** checkpoints[k] is the cell index of number k+1. Length >= 2. checkpoints[0] = start, last = end. */
  checkpoints: number[];
  walls: Wall[];
}

/** A full solution: every cell exactly once, starting at checkpoints[0], ending at last checkpoint. */
export type Solution = number[];

export interface LevelMetrics {
  checkpoints: number;
  walls: number;
  turns: number;            // direction changes along the solution
  /** 0..1: share of solution edges derivable by pure forced-move logic before any guess. */
  logicRatio: number;
  /** number of search branches the solver needed (proxy for guessing). */
  guesses: number;
  /** 0..100 composite difficulty score from rater. */
  score: number;
  band: Difficulty;
}

/** A stored level (row in `levels`). */
export interface Level {
  id: string;
  code: string;             // e.g. "M7-0042"
  size: number;
  difficulty: Difficulty;
  puzzle: Puzzle;
  solution?: Solution;      // omitted when served for races
  metrics?: LevelMetrics;
}

export type ValidationResult =
  | { ok: true }
  | { ok: false; reason: string; atStep?: number };

/**
 * Engine public API (implemented in src/games/path/engine/index.ts):
 *
 *   neighbors(size, idx): number[]
 *   wallKey(a, b): string                                  // "a-b" with a<b
 *   isAdjacent(size, a, b): boolean
 *   hasWall(puzzle, a, b): boolean
 *   validatePuzzleShape(puzzle): ValidationResult          // bounds, wall adjacency, distinct checkpoints
 *   validateSolution(puzzle, path): ValidationResult       // complete & legal full solution
 *   validatePartial(puzzle, path): ValidationResult        // legal prefix (for live input)
 *   countSolutions(puzzle, limit = 2, budget?): { count: number; first?: Solution; exhausted: boolean; nodes: number }
 *   solve(puzzle): Solution | null
 *   rate(puzzle, solution): LevelMetrics
 *   makeUnique(puzzle, solution, opts?): { puzzle: Puzzle; added: Wall[]; ok: boolean }  // add walls/checkpoints until unique
 *   canonicalHash(puzzle): string                          // invariant under 8 symmetries
 *   nextHint(puzzle, solution, path): { truncateTo: number; next: number }  // keep path[0..truncateTo), then step into `next`
 *   createRng(seed: number | string): () => number
 *   randomHamiltonianPath(size, rng): Solution             // backbite
 *   generateLevel(size, difficulty, rng): { puzzle: Puzzle; solution: Solution; metrics: LevelMetrics }  // algorithmic fallback
 *   placeCheckpoints(solution, count, rng): number[]
 */
