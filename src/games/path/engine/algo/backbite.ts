import type { Solution } from '../types';
import { neighbors } from '../grid';
import type { Rng } from './rng';
import { randInt } from './rng';

/** Boustrophedon path covering the grid row by row. */
export function serpentine(size: number): number[] {
  const out: number[] = [];
  for (let r = 0; r < size; r++) {
    for (let k = 0; k < size; k++) out.push(r * size + (r % 2 === 0 ? k : size - 1 - k));
  }
  return out;
}

/**
 * Random Hamiltonian path on an open size x size grid via the backbite Markov chain,
 * starting from a serpentine. Runs ~ 20 * N^2 * ln(N^2) moves, which mixes well for N <= 9.
 */
export function randomHamiltonianPath(size: number, rng: Rng, iterations?: number): Solution {
  const N = size * size;
  let path = serpentine(size);
  // Random initial orientation (transpose) so the starting snake is not biased to rows.
  if (rng() < 0.5) path = path.map((c) => (c % size) * size + Math.floor(c / size));
  const pos = new Int32Array(N);
  path.forEach((c, i) => (pos[c] = i));
  const iters = iterations ?? Math.ceil(20 * N * Math.log(N));
  const nbrs: number[][] = [];
  for (let c = 0; c < N; c++) nbrs.push(neighbors(size, c));

  const reverse = (lo: number, hi: number) => {
    while (lo < hi) {
      const a = path[lo];
      const b = path[hi];
      path[lo] = b;
      path[hi] = a;
      pos[b] = lo;
      pos[a] = hi;
      lo++;
      hi--;
    }
  };

  for (let it = 0; it < iters; it++) {
    if (rng() < 0.5) {
      // backbite at the head (index 0)
      const head = path[0];
      const ns = nbrs[head];
      const n = ns[randInt(rng, ns.length)];
      const j = pos[n];
      if (j === 1) continue;
      // edge (path[j-1], path[j]) removed, edge (head, path[j]) added: reverse [0, j-1]
      reverse(0, j - 1);
    } else {
      const tail = path[N - 1];
      const ns = nbrs[tail];
      const n = ns[randInt(rng, ns.length)];
      const j = pos[n];
      if (j === N - 2) continue;
      reverse(j + 1, N - 1);
    }
  }
  return path;
}
