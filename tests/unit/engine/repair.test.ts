import { describe, expect, it } from 'vitest';
import type { Puzzle } from '../../../src/games/path/engine';
import {
  countSolutions,
  createRng,
  makeUnique,
  pathEdgeSet,
  placeCheckpoints,
  randInt,
  randomHamiltonianPath,
  validateSolution,
  wallKey,
} from '../../../src/games/path/engine';

describe('makeUnique', () => {
  for (const size of [4, 5, 6, 7]) {
    it(`always yields a unique puzzle keeping the intended solution (${size}x${size})`, () => {
      const rng = createRng(`mu-${size}`);
      for (let t = 0; t < 60; t++) {
        const sol = randomHamiltonianPath(size, rng);
        const p: Puzzle = { size, checkpoints: placeCheckpoints(sol, 2 + randInt(rng, 4), rng), walls: [] };
        const res = makeUnique(p, sol, { maxSteps: 200 });
        expect(res.ok).toBe(true);
        const r = countSolutions(res.puzzle, 2);
        expect(r.count).toBe(1);
        expect(r.exhausted).toBe(false);
        expect(r.first).toEqual(sol);
        expect(validateSolution(res.puzzle, sol).ok).toBe(true);
        const used = pathEdgeSet(sol);
        for (const w of res.added) {
          expect(used.has(wallKey(w[0], w[1]))).toBe(false);
          expect(w[0]).toBeLessThan(w[1]);
        }
      }
    });
  }

  it('uses checkpoints once the wall cap is reached', () => {
    const rng = createRng('mu-cap');
    for (let t = 0; t < 30; t++) {
      const sol = randomHamiltonianPath(6, rng);
      const p: Puzzle = { size: 6, checkpoints: [sol[0], sol[35]], walls: [] };
      const res = makeUnique(p, sol, { maxWalls: 2, maxSteps: 200 });
      expect(res.ok).toBe(true);
      expect(res.added.length).toBeLessThanOrEqual(2);
      expect(countSolutions(res.puzzle, 2).count).toBe(1);
    }
  });

  it('returns ok=false when the step limit is hit', () => {
    const sol = randomHamiltonianPath(7, createRng('mu-limit'));
    const res = makeUnique({ size: 7, checkpoints: [sol[0], sol[48]], walls: [] }, sol, { maxSteps: 1 });
    expect(res.ok).toBe(false);
    expect(res.steps).toBe(1);
  });
});
