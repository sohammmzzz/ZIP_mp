import type { Puzzle, Solution } from './types';
import { validatePartial, validatePuzzleShape } from './validate';
import { wallKey, wallSet } from './grid';

/** Default node budget. A 7x7 uniqueness check typically needs a few hundred to a few thousand nodes. */
export const DEFAULT_SOLVER_BUDGET = 2_000_000;

export interface CountResult {
  /** Number of solutions found, capped at `limit`. */
  count: number;
  /** First solution found (if any). */
  first?: Solution;
  /**
   * true when the node budget ran out before the search finished, i.e. the result is
   * INCONCLUSIVE (count is a lower bound). false means the search completed or stopped because
   * `limit` solutions were found — `count` is then exact up to `limit`.
   */
  exhausted: boolean;
  /** Search nodes expanded. */
  nodes: number;
  /** Nodes where the solver had to choose between 2+ candidate moves (guess proxy). */
  branches: number;
  /** Second solution found (when count >= 2); handy for repair. */
  second?: Solution;
}

export interface CountOptions {
  /**
   * Only count solutions that begin with this legal prefix (e.g. the player's current line).
   * An illegal prefix yields count 0.
   */
  prefix?: readonly number[];
}

/**
 * Counts solutions up to `limit` with a pruned DFS, under the FREE-END rules (see validate.ts):
 * start on checkpoint 1, checkpoints in order, cover every cell, end on any cell once the last
 * checkpoint has been passed.
 *
 * Pruning:
 *  - ordered checkpoints: only the next checkpoint may be entered;
 *  - Manhattan reachability of the next checkpoint within the remaining cell budget;
 *  - dead ends: an unvisited cell with no free neighbour kills the branch; a cell with exactly one
 *    free neighbour can only be the final cell, so at most one may exist, and it may not be a
 *    checkpoint other than the last;
 *  - forced moves: a head neighbour with one onward exit that is skipped now becomes a dead end
 *    (= the final cell). So with the final cell already pinned it must be entered now (two such
 *    neighbours kill the branch); without a pinned end, three such neighbours kill the branch;
 *  - connectivity: all unvisited cells must be reachable from the head, and the next checkpoint must be
 *    reachable without passing through a later checkpoint;
 *  - move ordering: fewest onward exits first (Warnsdorff);
 *  - node budget.
 */
export function countSolutions(
  puzzle: Puzzle,
  limit = 2,
  budget: number = DEFAULT_SOLVER_BUDGET,
  opts: CountOptions = {},
): CountResult {
  const none: CountResult = { count: 0, exhausted: false, nodes: 0, branches: 0 };
  if (!validatePuzzleShape(puzzle).ok) return none;
  const size = puzzle.size;
  const N = size * size;
  const cps = puzzle.checkpoints;
  const K = cps.length;
  const start = cps[0];

  // Open adjacency in flat arrays.
  const ws = wallSet(puzzle);
  const adj = new Int16Array(N * 4).fill(-1);
  const deg = new Uint8Array(N);
  for (let c = 0; c < N; c++) {
    const r = Math.floor(c / size);
    const col = c - r * size;
    const cand: number[] = [];
    if (r > 0) cand.push(c - size);
    if (col > 0) cand.push(c - 1);
    if (col < size - 1) cand.push(c + 1);
    if (r < size - 1) cand.push(c + size);
    for (const d of cand) {
      if (!ws.has(wallKey(c, d))) adj[c * 4 + deg[c]++] = d;
    }
  }
  const cpIdx = new Int16Array(N).fill(-1);
  for (let i = 0; i < K; i++) cpIdx[cps[i]] = i;
  const rowOf = new Int16Array(N);
  const colOf = new Int16Array(N);
  for (let c = 0; c < N; c++) {
    rowOf[c] = Math.floor(c / size);
    colOf[c] = c % size;
  }

  const visited = new Uint8Array(N);
  const path = new Int16Array(N);
  const mark = new Int32Array(N);
  let stamp = 0;
  const queue = new Int16Array(N);
  const deferred = new Int16Array(N);
  const freeDeg = new Uint8Array(N);
  /** Set by feasible(): the cell pinned as the final cell by a dead end, or -1. */
  let pinnedEnd = -1;

  let count = 0;
  let first: Solution | undefined;
  let second: Solution | undefined;
  let nodes = 0;
  let branches = 0;
  let aborted = false;

  // candidate buffers per depth
  const candBuf = new Int16Array(N * 4);
  const candKey = new Int16Array(N * 4);

  /** returns false if the position is dead */
  function feasible(cur: number, depth: number, k: number): boolean {
    const remaining = N - depth;
    const target = k < K ? cps[k] : -1;
    if (target !== -1) {
      // Manhattan reachability of next checkpoint.
      const md = Math.abs(rowOf[cur] - rowOf[target]) + Math.abs(colOf[cur] - colOf[target]);
      if (md > remaining) return false;
    }

    // Free degrees and dead ends.
    pinnedEnd = -1;
    for (let u = 0; u < N; u++) {
      if (visited[u]) continue;
      let f = 0;
      const base = u * 4;
      for (let j = 0; j < deg[u]; j++) {
        const v = adj[base + j];
        if (!visited[v] || v === cur) f++;
      }
      freeDeg[u] = f;
      if (f < 2) {
        if (f === 0) return false;
        // u can be entered but never left: it must be the final cell.
        if (pinnedEnd !== -1) return false;
        if (cpIdx[u] !== -1 && cpIdx[u] < K - 1) return false;
        pinnedEnd = u;
      }
    }

    // Connectivity with checkpoint-order awareness.
    stamp++;
    let qh = 0;
    let qt = 0;
    let dn = 0;
    let reached = 0;
    mark[cur] = stamp;
    queue[qt++] = cur;
    let targetReached = target === -1;
    // Phase 1: do not expand through later checkpoints (they cannot be passed before `target`).
    while (qh < qt) {
      const x = queue[qh++];
      const b = x * 4;
      for (let j = 0; j < deg[x]; j++) {
        const v = adj[b + j];
        if (visited[v] || mark[v] === stamp) continue;
        mark[v] = stamp;
        reached++;
        if (v === target) targetReached = true;
        if (cpIdx[v] > k) deferred[dn++] = v;
        else queue[qt++] = v;
      }
    }
    if (!targetReached) return false;
    // Phase 2: plain connectivity, continuing through the deferred checkpoints.
    for (let i = 0; i < dn; i++) queue[qt++] = deferred[i];
    while (qh < qt) {
      const x = queue[qh++];
      const b = x * 4;
      for (let j = 0; j < deg[x]; j++) {
        const v = adj[b + j];
        if (visited[v] || mark[v] === stamp) continue;
        mark[v] = stamp;
        reached++;
        queue[qt++] = v;
      }
    }
    return reached === remaining;
  }

  function dfs(cur: number, depth: number, k: number): void {
    if (depth === N) {
      // every cell covered and checkpoints only ever entered in order ⇒ a solution
      count++;
      const sol = Array.from(path);
      if (count === 1) first = sol;
      else if (count === 2) second = sol;
      return;
    }
    if (++nodes > budget) {
      aborted = true;
      return;
    }
    if (!feasible(cur, depth, k)) return;
    const pinned = pinnedEnd;

    // Gather candidates.
    const base = depth * 4;
    let nc = 0;
    let forced = -1;
    let forcedCount = 0;
    const cb = cur * 4;
    for (let j = 0; j < deg[cur]; j++) {
      const v = adj[cb + j];
      if (visited[v]) continue;
      const ci = cpIdx[v];
      if (ci !== -1 && ci !== k) continue;
      // onward exits (excluding cur)
      const onward = freeDeg[v] - 1;
      // a cell with no onward exit can only be entered as the very last cell
      if (onward === 0 && depth + 1 !== N) continue;
      if (onward === 1) {
        forcedCount++;
        forced = v;
      }
      candBuf[base + nc] = v;
      candKey[base + nc] = onward;
      nc++;
    }
    if (pinned !== -1) {
      if (forcedCount > 1) return;
      if (forcedCount === 1) {
        candBuf[base] = forced;
        nc = 1;
      }
    } else if (forcedCount > 2) return;
    if (nc > 1) {
      // insertion sort by onward exits
      for (let a = 1; a < nc; a++) {
        const v = candBuf[base + a];
        const key = candKey[base + a];
        let b = a - 1;
        while (b >= 0 && candKey[base + b] > key) {
          candBuf[base + b + 1] = candBuf[base + b];
          candKey[base + b + 1] = candKey[base + b];
          b--;
        }
        candBuf[base + b + 1] = v;
        candKey[base + b + 1] = key;
      }
    }
    if (nc > 1) branches++;
    for (let i = 0; i < nc; i++) {
      const v = candBuf[base + i];
      visited[v] = 1;
      path[depth] = v;
      dfs(v, depth + 1, cpIdx[v] === k ? k + 1 : k);
      visited[v] = 0;
      if (count >= limit || aborted) return;
    }
  }

  if (K < 2) return none;
  const prefix = opts.prefix && opts.prefix.length ? opts.prefix : [start];
  if (!validatePartial(puzzle, prefix).ok) return none;
  let k = 0;
  for (let i = 0; i < prefix.length; i++) {
    visited[prefix[i]] = 1;
    path[i] = prefix[i];
    if (cpIdx[prefix[i]] !== -1) k++;
  }
  dfs(prefix[prefix.length - 1], prefix.length, k);

  const res: CountResult = { count: Math.min(count, limit), exhausted: aborted, nodes, branches };
  if (first) res.first = first;
  if (second) res.second = second;
  return res;
}

/** Returns one solution or null (null also when the budget runs out). */
export function solve(puzzle: Puzzle, budget: number = DEFAULT_SOLVER_BUDGET): Solution | null {
  const r = countSolutions(puzzle, 1, budget);
  return r.first ?? null;
}

/** true only when the solver proves exactly one solution within budget. */
export function isUnique(puzzle: Puzzle, budget: number = DEFAULT_SOLVER_BUDGET): boolean {
  const r = countSolutions(puzzle, 2, budget);
  return r.count === 1 && !r.exhausted;
}

/** A full solution that starts with `prefix`, or null if it can't be completed (or the budget ran out). */
export function completeFrom(
  puzzle: Puzzle,
  prefix: readonly number[],
  budget: number = DEFAULT_SOLVER_BUDGET,
): Solution | null {
  const r = countSolutions(puzzle, 1, budget, { prefix });
  return r.first ?? null;
}
