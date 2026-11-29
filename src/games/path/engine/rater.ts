import type { Difficulty, LevelMetrics, Puzzle, Solution } from './types';
import { countTurns, wallKey, wallSet } from './grid';
import { countSolutions } from './solver';

/**
 * Difficulty rater.
 *
 * 1. `logicPass` — a "human-style" deduction over edges (each edge is unknown / in / out):
 *    - degree: the start cell needs exactly 1 path edge; the end is free (any cell after the last
 *      checkpoint) and is only fixed once deduced (a cell with one possible edge); others need 2. A cell whose
 *      in-edges already meet its degree closes its other edges; a cell whose in + unknown edges equal
 *      its degree must use all of them (this covers "a cell with only 2 open sides uses both" and
 *      corridors forced by walls, which chain through repeated propagation);
 *    - fragments: in-edges form path fragments. An edge that would close a loop, join start to end
 *      before every cell is covered, or join fragments whose checkpoint sequences are not one
 *      consecutive ordered run (e.g. 3 next to 5) is excluded. This also captures "two
 *      non-consecutive checkpoints may never be neighbours on the path".
 *    logicRatio = edges proven "in" / (N - 1).
 * 2. guesses = branch count of the full solver while proving uniqueness (limit 2).
 * 3. score (0..100) = 100 * (0.50 * (1 - logicRatio)
 *                            + 0.30 * min(1, log2(1 + guesses) / log2(1 + GUESS_CAP))
 *                            + 0.20 * sparsity)
 *    where sparsity = 1 - clamp((checkpoints / N - 0.10) / 0.25) — fewer clues reads harder.
 * 4. band: score < EASY_MAX -> easy, score < MEDIUM_MAX -> medium, else hard.
 *
 * Thresholds tuned against `generateLevel` output on 6x6 / 7x7 (see tests/unit/engine/generate.test.ts):
 *   EASY_MAX = 30, MEDIUM_MAX = 52, GUESS_CAP = 64.
 */
export const EASY_MAX = 30;
export const MEDIUM_MAX = 52;
export const GUESS_CAP = 64;

export interface LogicResult {
  /** Edges (as [a,b], a<b) proven to be on the path. */
  inEdges: [number, number][];
  /** inEdges.length / (N-1). */
  ratio: number;
  /** true if the pass found a contradiction (puzzle unsolvable). */
  contradiction: boolean;
}

export function logicPass(puzzle: Puzzle): LogicResult {
  const { size, checkpoints } = puzzle;
  const N = size * size;
  const K = checkpoints.length;
  const start = checkpoints[0];
  const ws = wallSet(puzzle);

  // Edges.
  const ea: number[] = [];
  const eb: number[] = [];
  const cellEdges: number[][] = Array.from({ length: N }, () => []);
  for (let c = 0; c < N; c++) {
    const r = Math.floor(c / size);
    const col = c % size;
    const add = (d: number) => {
      if (ws.has(wallKey(c, d))) return;
      const id = ea.length;
      ea.push(c);
      eb.push(d);
      cellEdges[c].push(id);
      cellEdges[d].push(id);
    };
    if (col < size - 1) add(c + 1);
    if (r < size - 1) add(c + size);
  }
  const E = ea.length;
  const state = new Int8Array(E); // 0 unknown, 1 in, -1 out
  // Free-end rules: the line ends on SOME cell after the last checkpoint. `need` is the upper bound
  // on path edges per cell (1 for start / the deduced end, else 2); a cell that may be the end
  // (the last checkpoint or any non-checkpoint) needs at least 1 until the end is known.
  const need = new Uint8Array(N).fill(2);
  need[start] = 1;
  const cpIdx = new Int16Array(N).fill(-1);
  checkpoints.forEach((c, i) => (cpIdx[c] = i));
  const canEnd = (c: number) => c !== start && (cpIdx[c] === -1 || cpIdx[c] === K - 1);
  let end = -1; // deduced final cell
  const lowerNeed = (c: number) => (c === start || c === end ? 1 : end === -1 && canEnd(c) ? 1 : 2);

  // Fragment bookkeeping (valid at fragment endpoints).
  const other = new Int32Array(N);
  const len = new Int32Array(N).fill(1);
  const near = new Int16Array(N); // checkpoint index nearest to this end, -1 none
  for (let c = 0; c < N; c++) {
    other[c] = c;
    near[c] = cpIdx[c];
  }
  const onDeg = new Uint8Array(N);
  let contradiction = false;
  let inCount = 0;

  const joinOk = (x: number, y: number): boolean => {
    const ox = other[x];
    const oy = other[y];
    if (ox === y) return false; // loop
    const total = len[x] + len[y];
    const ends = new Set([ox, oy]);
    if (end !== -1 && ends.has(start) && ends.has(end) && total < N) return false;
    // x or y being start/end with degree need 1 and already used is handled by degree rule
    const nx = near[x];
    const ny = near[y];
    if (nx === -1 || ny === -1) return true;
    const d = ny - nx;
    if (d !== 1 && d !== -1) return false;
    const dA = Math.sign(nx - near[ox]); // direction of A's run arriving at x
    const dB = Math.sign(near[oy] - ny); // direction of B's run leaving y
    if (dA !== 0 && dA !== d) return false;
    if (dB !== 0 && dB !== d) return false;
    return true;
  };

  const setIn = (e: number) => {
    const x = ea[e];
    const y = eb[e];
    state[e] = 1;
    inCount++;
    onDeg[x]++;
    onDeg[y]++;
    const ox = other[x];
    const oy = other[y];
    const nOx = near[ox] !== -1 ? near[ox] : near[y];
    const nOy = near[oy] !== -1 ? near[oy] : near[x];
    const L = len[x] + len[y];
    other[ox] = oy;
    other[oy] = ox;
    near[ox] = nOx;
    near[oy] = nOy;
    len[ox] = L;
    len[oy] = L;
  };

  let changed = true;
  while (changed && !contradiction) {
    changed = false;
    // Degree rules.
    for (let c = 0; c < N; c++) {
      let on = 0;
      let unk = 0;
      for (const e of cellEdges[c]) {
        if (state[e] === 1) on++;
        else if (state[e] === 0) unk++;
      }
      let lo = lowerNeed(c);
      if (on > need[c] || on + unk < lo) {
        contradiction = true;
        break;
      }
      if (lo === 1 && need[c] === 2 && on + unk === 1) {
        // Only one way in and no way out: this cell is the end.
        if (end !== -1 && end !== c) {
          contradiction = true;
          break;
        }
        end = c;
        need[c] = 1;
        lo = 1;
        changed = true;
      }
      if (unk === 0) continue;
      if (on === need[c]) {
        for (const e of cellEdges[c]) if (state[e] === 0) state[e] = -1;
        changed = true;
      } else if (on + unk === lo) {
        for (const e of cellEdges[c]) {
          if (state[e] !== 0) continue;
          const x = ea[e];
          const y = eb[e];
          if (onDeg[x] >= need[x] || onDeg[y] >= need[y] || !joinOk(x, y)) {
            contradiction = true;
            break;
          }
          setIn(e);
        }
        changed = true;
        if (contradiction) break;
      }
    }
    if (contradiction) break;
    // Fragment rules.
    for (let e = 0; e < E; e++) {
      if (state[e] !== 0) continue;
      const x = ea[e];
      const y = eb[e];
      if (onDeg[x] >= need[x] || onDeg[y] >= need[y]) continue; // degree rule will close it
      if (!joinOk(x, y)) {
        state[e] = -1;
        changed = true;
      }
    }
  }

  const inEdges: [number, number][] = [];
  for (let e = 0; e < E; e++) if (state[e] === 1) inEdges.push([ea[e], eb[e]]);
  return { inEdges, ratio: N > 1 ? inCount / (N - 1) : 1, contradiction };
}

export function bandForScore(score: number): Difficulty {
  if (score < EASY_MAX) return 'easy';
  if (score < MEDIUM_MAX) return 'medium';
  return 'hard';
}

/** Score range [lo, hi) for a band (used by the generator to pick the closest candidate). */
export function bandRange(band: Difficulty): [number, number] {
  if (band === 'easy') return [0, EASY_MAX];
  if (band === 'medium') return [EASY_MAX, MEDIUM_MAX];
  return [MEDIUM_MAX, 101];
}

export function rate(puzzle: Puzzle, solution: Solution): LevelMetrics {
  const N = puzzle.size * puzzle.size;
  const logic = logicPass(puzzle);
  const sr = countSolutions(puzzle, 2);
  const guesses = sr.branches;
  const logicRatio = Math.round(logic.ratio * 1000) / 1000;
  const guessTerm = Math.min(1, Math.log2(1 + guesses) / Math.log2(1 + GUESS_CAP));
  const density = puzzle.checkpoints.length / N;
  const sparsity = 1 - Math.min(1, Math.max(0, (density - 0.1) / 0.25));
  const raw = 0.5 * (1 - logic.ratio) + 0.3 * guessTerm + 0.2 * sparsity;
  const score = Math.max(0, Math.min(100, Math.round(raw * 100)));
  return {
    checkpoints: puzzle.checkpoints.length,
    walls: puzzle.walls.length,
    turns: countTurns(solution),
    logicRatio,
    guesses,
    score,
    band: bandForScore(score),
  };
}
