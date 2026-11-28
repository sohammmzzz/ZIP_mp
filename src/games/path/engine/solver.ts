import type { Puzzle, Solution } from './types';
import { validatePuzzleShape } from './validate';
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

/**
 * Counts solutions up to `limit` with a pruned DFS.
 *
 * Pruning:
 *  - ordered checkpoints: only the next checkpoint may be entered; the last one only as the final cell;
 *  - checkerboard parity of the end cell (static);
 *  - Manhattan reachability of the next checkpoint within the remaining cell budget;
 *  - dead ends: any unvisited non-end cell with < 2 free neighbours kills the branch;
 *  - forced moves: a non-end neighbour of the head with exactly 2 free neighbours (head + one)
 *    must be entered now; two such neighbours kill the branch;
 *  - connectivity: all unvisited cells must be reachable from the head, and the next checkpoint must be
 *    reachable without passing through a later checkpoint;
 *  - move ordering: fewest onward exits first (Warnsdorff);
 *  - node budget.
 */
export function countSolutions(
  puzzle: Puzzle,
  limit = 2,
  budget: number = DEFAULT_SOLVER_BUDGET,
): CountResult {
  const none: CountResult = { count: 0, exhausted: false, nodes: 0, branches: 0 };
  if (!validatePuzzleShape(puzzle).ok) return none;
  const size = puzzle.size;
  const N = size * size;
  const cps = puzzle.checkpoints;
  const K = cps.length;
  const start = cps[0];
  const end = cps[K - 1];

  // Static parity: path of N cells alternates colours.
  const colour = (c: number) => ((Math.floor(c / size) + (c % size)) & 1);
  if ((colour(start) ^ ((N - 1) & 1)) !== colour(end)) return none;
  // Each checkpoint k must be reachable at some step with matching parity: always true individually,
  // but checkpoint k must be at a step >= k. Fine — handled by search.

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
    // Manhattan reachability of next checkpoint.
    const target = cps[k];
    const md = Math.abs(rowOf[cur] - rowOf[target]) + Math.abs(colOf[cur] - colOf[target]);
    if (md > remaining) return false;

    // Free degrees and dead ends.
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
        if (u !== end) return false;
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
    let targetReached = false;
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
      // entry rules guarantee cur === end and all checkpoints visited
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
      if (v === end && depth + 1 !== N) continue;
      // onward exits (excluding cur)
      const onward = freeDeg[v] - 1;
      if (v !== end && onward === 1) {
        forcedCount++;
        forced = v;
      }
      candBuf[base + nc] = v;
      candKey[base + nc] = onward;
      nc++;
    }
    if (forcedCount > 1) return;
    if (forcedCount === 1) {
      candBuf[base] = forced;
      nc = 1;
    } else if (nc > 1) {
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

  visited[start] = 1;
  path[0] = start;
  if (K === 1) return none;
  dfs(start, 1, 1);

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
