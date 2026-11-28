import { describe, expect, it } from 'vitest';
import type { Difficulty } from '../../../src/games/path/engine';
import {
  countSolutions,
  createRng,
  generateLevel,
  logicPass,
  pathEdgeSet,
  randomHamiltonianPath,
  rate,
  validatePuzzleShape,
  validateSolution,
  wallKey,
} from '../../../src/games/path/engine';

describe('createRng', () => {
  it('is deterministic per seed', () => {
    const a = createRng('seed-1');
    const b = createRng('seed-1');
    const c = createRng('seed-2');
    const sa = Array.from({ length: 5 }, a);
    expect(Array.from({ length: 5 }, b)).toEqual(sa);
    expect(Array.from({ length: 5 }, c)).not.toEqual(sa);
    expect(createRng(42)()).toBe(createRng('42')());
    for (const x of sa) expect(x >= 0 && x < 1).toBe(true);
  });
});

describe('randomHamiltonianPath', () => {
  it('produces valid, varied Hamiltonian paths for sizes 3..9', () => {
    const rng = createRng('hp');
    for (let size = 3; size <= 9; size++) {
      const seen = new Set<string>();
      for (let i = 0; i < 10; i++) {
        const path = randomHamiltonianPath(size, rng);
        const ok = validateSolution({ size, checkpoints: [path[0], path[path.length - 1]], walls: [] }, path);
        expect(ok.ok).toBe(true);
        seen.add(path.join(','));
      }
      if (size >= 4) expect(seen.size).toBeGreaterThan(5);
    }
  });
});

describe('rate / logicPass', () => {
  it('logic deductions are sound (subset of the unique solution)', () => {
    const rng = createRng('logic');
    for (let i = 0; i < 60; i++) {
      const lvl = generateLevel(i % 2 ? 6 : 7, (['easy', 'medium', 'hard'] as const)[i % 3], rng);
      const lp = logicPass(lvl.puzzle);
      expect(lp.contradiction).toBe(false);
      const used = pathEdgeSet(lvl.solution);
      for (const [a, b] of lp.inEdges) expect(used.has(wallKey(a, b))).toBe(true);
      const m = rate(lvl.puzzle, lvl.solution);
      expect(m).toEqual(lvl.metrics);
      expect(m.score).toBeGreaterThanOrEqual(0);
      expect(m.score).toBeLessThanOrEqual(100);
      expect(m.logicRatio).toBeGreaterThanOrEqual(0);
      expect(m.logicRatio).toBeLessThanOrEqual(1);
    }
  });
});

describe('generateLevel', () => {
  const N_PER = 200;
  for (const size of [6, 7]) {
    for (const d of ['easy', 'medium', 'hard'] as Difficulty[]) {
      it(`${N_PER}/${N_PER} unique for ${size}x${size} ${d}`, () => {
        const rng = createRng(`gen-${size}-${d}`);
        let unique = 0;
        let inBand = 0;
        let genMs = 0;
        let checkMs = 0;
        let cps = 0;
        let walls = 0;
        let logic = 0;
        let guesses = 0;
        for (let i = 0; i < N_PER; i++) {
          const t0 = performance.now();
          const lvl = generateLevel(size, d, rng);
          const t1 = performance.now();
          const r = countSolutions(lvl.puzzle, 2);
          const t2 = performance.now();
          genMs += t1 - t0;
          checkMs += t2 - t1;
          expect(validatePuzzleShape(lvl.puzzle).ok).toBe(true);
          expect(validateSolution(lvl.puzzle, lvl.solution).ok).toBe(true);
          if (r.count === 1 && !r.exhausted && r.first!.join(',') === lvl.solution.join(',')) unique++;
          if (lvl.metrics.band === d) inBand++;
          cps += lvl.metrics.checkpoints;
          walls += lvl.metrics.walls;
          logic += lvl.metrics.logicRatio;
          guesses += lvl.metrics.guesses;
        }
        console.log(
          `[engine] ${size}x${size} ${d}: unique ${unique}/${N_PER}, in-band ${inBand}/${N_PER}, ` +
            `generateLevel avg ${(genMs / N_PER).toFixed(2)}ms, uniqueness check avg ${(checkMs / N_PER).toFixed(3)}ms, ` +
            `avg cp ${(cps / N_PER).toFixed(1)}, walls ${(walls / N_PER).toFixed(1)}, ` +
            `logic ${(logic / N_PER).toFixed(2)}, guesses ${(guesses / N_PER).toFixed(1)}`,
        );
        expect(unique).toBe(N_PER);
        expect(inBand).toBeGreaterThanOrEqual(N_PER * 0.9);
      }, 120_000);
    }
  }

  it('supports sizes 3..9', () => {
    const rng = createRng('sizes');
    for (let size = 3; size <= 9; size++) {
      for (const d of ['easy', 'medium', 'hard'] as Difficulty[]) {
        const lvl = generateLevel(size, d, rng, { maxAttempts: 5 });
        const r = countSolutions(lvl.puzzle, 2);
        expect(r.count).toBe(1);
        expect(r.exhausted).toBe(false);
      }
    }
  }, 120_000);

  it('is deterministic for a given seed', () => {
    const a = generateLevel(7, 'medium', createRng('det'));
    const b = generateLevel(7, 'medium', createRng('det'));
    expect(a).toEqual(b);
  });
});
