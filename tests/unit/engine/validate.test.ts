import { describe, expect, it } from 'vitest';
import type { Puzzle } from '../../../src/games/path/engine';
import { validatePartial, validatePuzzleShape, validateSolution, serpentine } from '../../../src/games/path/engine';

// 3x3 serpentine: 0 1 2 / 5 4 3 / 6 7 8 -> path 0,1,2,5,4,3,6,7,8
const sol = serpentine(3);
const puzzle: Puzzle = { size: 3, checkpoints: [0, 4, 8], walls: [[1, 4]] };

describe('validatePuzzleShape', () => {
  it('accepts a sane puzzle', () => expect(validatePuzzleShape(puzzle).ok).toBe(true));
  it('rejects bad size', () => expect(validatePuzzleShape({ ...puzzle, size: 2 }).ok).toBe(false));
  it('rejects one checkpoint', () => expect(validatePuzzleShape({ ...puzzle, checkpoints: [0] }).ok).toBe(false));
  it('rejects duplicate checkpoints', () =>
    expect(validatePuzzleShape({ ...puzzle, checkpoints: [0, 0, 8] }).ok).toBe(false));
  it('rejects out-of-bounds checkpoints', () =>
    expect(validatePuzzleShape({ ...puzzle, checkpoints: [0, 9] }).ok).toBe(false));
  it('rejects non-adjacent walls', () => {
    expect(validatePuzzleShape({ ...puzzle, walls: [[0, 4]] }).ok).toBe(false);
    expect(validatePuzzleShape({ ...puzzle, walls: [[2, 3]] }).ok).toBe(false); // row wrap
  });
  it('rejects duplicate walls', () =>
    expect(validatePuzzleShape({ ...puzzle, walls: [[1, 4], [4, 1]] }).ok).toBe(false));
});

describe('validateSolution', () => {
  it('accepts the serpentine', () => expect(validateSolution(puzzle, sol)).toEqual({ ok: true }));
  it('rejects a diagonal step', () => {
    const r = validateSolution({ size: 3, checkpoints: [0, 8], walls: [] }, [0, 4, 1, 2, 5, 8]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.atStep).toBe(1);
  });
  it('rejects a wall crossing', () => {
    const r = validateSolution({ size: 3, checkpoints: [0, 8], walls: [[0, 1]] }, sol);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/wall/);
  });
  it('rejects a revisit', () => {
    const r = validateSolution({ size: 3, checkpoints: [0, 8], walls: [] }, [0, 1, 0, 3, 4, 5, 6, 7, 8]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/twice/);
  });
  it('rejects checkpoints out of order', () => {
    const r = validateSolution({ size: 3, checkpoints: [0, 4, 2, 8], walls: [] }, sol);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/before/);
  });
  it('rejects a short path', () => {
    expect(validateSolution(puzzle, sol.slice(0, 7)).ok).toBe(false);
  });
  it('rejects a path not starting on checkpoint 1', () => {
    expect(validateSolution({ size: 3, checkpoints: [8, 0], walls: [] }, sol).ok).toBe(false);
  });
  it('rejects an empty path', () => expect(validateSolution(puzzle, []).ok).toBe(false));
  it('rejects out-of-bounds cells', () =>
    expect(validateSolution({ size: 3, checkpoints: [0, 8], walls: [] }, [0, -1]).ok).toBe(false));
});

describe('validatePartial', () => {
  it('accepts empty and legal prefixes', () => {
    expect(validatePartial(puzzle, []).ok).toBe(true);
    for (let i = 1; i <= sol.length; i++) expect(validatePartial(puzzle, sol.slice(0, i)).ok).toBe(true);
  });
  it('rejects wrong start', () => expect(validatePartial(puzzle, [1]).ok).toBe(false));
  it('rejects wall crossing / diagonal / revisit', () => {
    expect(validatePartial({ size: 3, checkpoints: [0, 8], walls: [[0, 1]] }, [0, 1]).ok).toBe(false);
    expect(validatePartial(puzzle, [0, 4]).ok).toBe(false);
    expect(validatePartial(puzzle, [0, 1, 0]).ok).toBe(false);
  });
  it('rejects reaching a later checkpoint first', () => {
    expect(validatePartial({ size: 3, checkpoints: [0, 5, 1, 8], walls: [] }, [0, 1]).ok).toBe(false);
  });
  it('allows continuing past the final checkpoint (free end)', () => {
    const p = { size: 3, checkpoints: [0, 2], walls: [] as [number, number][] };
    expect(validatePartial(p, [0, 1, 2, 5]).ok).toBe(true);
    expect(validateSolution(p, [0, 1, 2, 5, 4, 3, 6, 7, 8]).ok).toBe(true);
  });
});
