import type { Puzzle, Solution, Wall } from './types';
import { clonePuzzle, normWall, pathEdgeSet, wallKey } from './grid';
import { countSolutions, DEFAULT_SOLVER_BUDGET } from './solver';

export interface MakeUniqueOptions {
  /** Max repair steps (each adds one wall or one checkpoint). Default 64. */
  maxSteps?: number;
  /** Max walls makeUnique may add; once reached it promotes checkpoints instead. Default Infinity. */
  maxWalls?: number;
  /** Max total walls on the puzzle (existing + added). Default Infinity. */
  maxTotalWalls?: number;
  /** Prefer promoting a checkpoint over adding a wall. Default false. */
  preferCheckpoints?: boolean;
  /** Solver node budget per check. Default DEFAULT_SOLVER_BUDGET. */
  budget?: number;
}

export interface MakeUniqueResult {
  puzzle: Puzzle;
  /** Walls added (normalised a<b). */
  added: Wall[];
  /** Checkpoint cells promoted (in the order they were added). */
  addedCheckpoints: number[];
  /** true when the final puzzle is proven to have exactly one solution. */
  ok: boolean;
  steps: number;
}

/** Inserts `cell` as a checkpoint at the position implied by its index in `solution`. */
export function promoteCheckpoint(puzzle: Puzzle, solution: Solution, cell: number): Puzzle {
  const pos = new Map<number, number>();
  solution.forEach((c, i) => pos.set(c, i));
  const cps = puzzle.checkpoints.includes(cell) ? puzzle.checkpoints.slice() : [...puzzle.checkpoints, cell];
  cps.sort((a, b) => (pos.get(a) ?? 0) - (pos.get(b) ?? 0));
  return { size: puzzle.size, checkpoints: cps, walls: puzzle.walls.map((w) => [w[0], w[1]] as Wall) };
}

/**
 * Adds walls / checkpoints until `solution` is the only solution.
 *
 * Each step finds an alternative solution, then either
 *  - walls the edge where the alternative first leaves the intended path (always an edge the intended
 *    solution does not use, so the intended path stays valid and the alternative dies), falling back to
 *    any other alternative-only edge nearest the divergence; or
 *  - promotes the intended solution's cell at the divergence point to a checkpoint.
 * Never walls an edge the intended solution uses. Stops when unique or after `maxSteps`.
 * If the solver budget runs out, a checkpoint is promoted (cheapest way to shrink the search).
 */
export function makeUnique(puzzle: Puzzle, solution: Solution, opts: MakeUniqueOptions = {}): MakeUniqueResult {
  const maxSteps = opts.maxSteps ?? 64;
  const maxWalls = opts.maxWalls ?? Infinity;
  const maxTotalWalls = opts.maxTotalWalls ?? Infinity;
  const budget = opts.budget ?? DEFAULT_SOLVER_BUDGET;
  const solEdges = pathEdgeSet(solution);
  const solKey = solution.join(',');
  const pos = new Map<number, number>();
  solution.forEach((c, i) => pos.set(c, i));

  let p = clonePuzzle(puzzle);
  const added: Wall[] = [];
  const addedCheckpoints: number[] = [];
  let steps = 0;

  for (;;) {
    const r = countSolutions(p, 2, budget);
    if (!r.exhausted && r.count === 1) {
      const ok = (r.first ?? []).join(',') === solKey;
      return { puzzle: p, added, addedCheckpoints, ok, steps };
    }
    if (!r.exhausted && r.count === 0) {
      // Should not happen if `solution` is valid for the input puzzle.
      return { puzzle: p, added, addedCheckpoints, ok: false, steps };
    }
    if (steps >= maxSteps) return { puzzle: p, added, addedCheckpoints, ok: false, steps };
    steps++;

    // Pick an alternative solution that is not the intended one.
    let alt: Solution | undefined;
    if (r.first && r.first.join(',') !== solKey) alt = r.first;
    else if (r.second && r.second.join(',') !== solKey) alt = r.second;

    if (!alt) {
      // Budget exhausted without a concrete alternative: promote the middle-most non-checkpoint cell.
      const cell = pickSpreadCell(p, solution);
      if (cell < 0) return { puzzle: p, added, addedCheckpoints, ok: false, steps };
      p = promoteCheckpoint(p, solution, cell);
      addedCheckpoints.push(cell);
      continue;
    }

    // Divergence index.
    let d = 1;
    while (d < alt.length && alt[d] === solution[d]) d++;

    const canWall = added.length < maxWalls && p.walls.length < maxTotalWalls;
    const wantCheckpoint = opts.preferCheckpoints || !canWall;
    if (wantCheckpoint) {
      const cell = solution[d];
      if (!p.checkpoints.includes(cell)) {
        p = promoteCheckpoint(p, solution, cell);
        addedCheckpoints.push(cell);
        continue;
      }
      if (!canWall) {
        const c2 = pickSpreadCell(p, solution);
        if (c2 < 0) return { puzzle: p, added, addedCheckpoints, ok: false, steps };
        p = promoteCheckpoint(p, solution, c2);
        addedCheckpoints.push(c2);
        continue;
      }
    }

    // Wall: alternative-only edge closest to the divergence (the divergence edge itself first).
    const existing = new Set(p.walls.map((w) => wallKey(w[0], w[1])));
    let best: Wall | null = null;
    let bestDist = Infinity;
    for (let i = 1; i < alt.length; i++) {
      const k = wallKey(alt[i - 1], alt[i]);
      if (solEdges.has(k) || existing.has(k)) continue;
      const dist = Math.abs(i - d);
      if (dist < bestDist) {
        bestDist = dist;
        best = normWall(alt[i - 1], alt[i]);
        if (dist === 0) break;
      }
    }
    if (!best) return { puzzle: p, added, addedCheckpoints, ok: false, steps };
    p.walls.push(best);
    added.push(best);
  }
}

/** Non-checkpoint cell of the solution farthest (in path position) from existing checkpoints. */
function pickSpreadCell(p: Puzzle, solution: Solution): number {
  const cpSet = new Set(p.checkpoints);
  const cpPos: number[] = [];
  solution.forEach((c, i) => {
    if (cpSet.has(c)) cpPos.push(i);
  });
  let best = -1;
  let bestGap = 0;
  for (let j = 1; j < cpPos.length; j++) {
    const gap = cpPos[j] - cpPos[j - 1];
    if (gap > bestGap && gap > 1) {
      bestGap = gap;
      best = solution[cpPos[j - 1] + Math.floor(gap / 2)];
    }
  }
  return best;
}
