import { describe, expect, it } from 'vitest';
import type { Puzzle, Wall } from '../../../src/games/path/engine';
import {
  allEdges,
  countSolutions,
  createRng,
  placeCheckpoints,
  randInt,
  randomHamiltonianPath,
  shuffle,
  solve,
  validateSolution,
  serpentine,
  isUnique,
} from '../../../src/games/path/engine';
import { bruteCount } from './helpers';

function randomPuzzle(size: number, seed: string): Puzzle {
  const rng = createRng(seed);
  const path = randomHamiltonianPath(size, rng);
  // Walls anywhere (may break the generating path -> sometimes 0 solutions).
  const walls = shuffle(rng, allEdges(size)).slice(0, randInt(rng, size + 2)) as Wall[];
  if (rng() < 0.2) {
    const cells = shuffle(rng, Array.from({ length: size * size }, (_, i) => i));
    return { size, checkpoints: cells.slice(0, 2 + randInt(rng, 3)), walls };
  }
  return { size, checkpoints: placeCheckpoints(path, 2 + randInt(rng, size), rng), walls };
}

describe('countSolutions', () => {
  it('solves a trivial 3x3', () => {
    const p: Puzzle = { size: 3, checkpoints: serpentine(3), walls: [] };
    const r = countSolutions(p, 2);
    expect(r.count).toBe(1);
    expect(r.first).toEqual(serpentine(3));
    expect(r.exhausted).toBe(false);
    expect(isUnique(p)).toBe(true);
  });

  it('free end: the path may continue past the last checkpoint', () => {
    // 3x3, checkpoints 0 then 2: 0,1,2 then 5,4,3,6,7,8 (ends past checkpoint 2) is a solution.
    const r = countSolutions({ size: 3, checkpoints: [0, 2], walls: [] }, 10);
    expect(r.count).toBeGreaterThan(0);
    expect(r.exhausted).toBe(false);
    expect(r.first?.length).toBe(9);
  });

  it('unsolvable when the start is on the minority colour (odd grid)', () => {
    // 5x5: 13 cells of colour 0, 12 of colour 1; a 25-cell path must start on colour 0. Cell 1 is colour 1.
    expect(countSolutions({ size: 5, checkpoints: [1, 0], walls: [] }, 2).count).toBe(0);
  });

  it('prefix: counts only completions of the given line', () => {
    const p = { size: 3, checkpoints: [0, 8], walls: [] as [number, number][] };
    const r = countSolutions(p, 10, undefined, { prefix: [0, 1, 2, 5] });
    expect(r.count).toBeGreaterThan(0);
    for (const s of [r.first, r.second]) if (s) expect(s.slice(0, 4)).toEqual([0, 1, 2, 5]);
    expect(countSolutions(p, 2, undefined, { prefix: [0, 4] }).count).toBe(0); // illegal prefix
  });

  it('returns 0 for invalid puzzles', () => {
    expect(countSolutions({ size: 4, checkpoints: [0, 0], walls: [] }).count).toBe(0);
  });

  for (const size of [4, 5]) {
    it(`matches a brute-force enumerator on random ${size}x${size} puzzles`, () => {
      let nonZero = 0;
      let multi = 0;
      const trials = size === 4 ? 200 : 80;
      for (let t = 0; t < trials; t++) {
        const p = randomPuzzle(size, `bf-${size}-${t}`);
        const expected = bruteCount(p);
        const got = countSolutions(p, 1_000_000_000);
        expect(got.exhausted).toBe(false);
        expect(got.count, JSON.stringify(p)).toBe(expected);
        const lim = countSolutions(p, 2);
        expect(lim.count).toBe(Math.min(2, expected));
        if (expected > 0) {
          nonZero++;
          expect(validateSolution(p, lim.first!).ok).toBe(true);
          expect(validateSolution(p, solve(p)!).ok).toBe(true);
        } else {
          expect(solve(p)).toBeNull();
        }
        if (expected > 1) {
          multi++;
          expect(validateSolution(p, lim.second!).ok).toBe(true);
          expect(lim.second).not.toEqual(lim.first);
        }
      }
      expect(nonZero).toBeGreaterThan(trials / 4);
      expect(multi).toBeGreaterThan(5);
    });
  }

  it('respects the node budget', () => {
    const p: Puzzle = { size: 7, checkpoints: [0, 48], walls: [] };
    const r = countSolutions(p, 1_000_000, 500);
    expect(r.exhausted).toBe(true);
    expect(r.nodes).toBeLessThanOrEqual(501);
  });
});
