import { describe, expect, it } from 'vitest';
import type { Puzzle } from '../../../src/games/path/engine';
import { nextHint, serpentine } from '../../../src/games/path/engine';

const sol = serpentine(3); // 0,1,2,5,4,3,6,7,8
const p: Puzzle = { size: 3, checkpoints: [0, 8], walls: [] };

describe('nextHint', () => {
  it('empty path -> start cell', () => expect(nextHint(p, sol, [])).toEqual({ truncateTo: 0, next: 0 }));
  it('correct prefix -> continue', () => expect(nextHint(p, sol, [0, 1, 2])).toEqual({ truncateTo: 3, next: 5 }));
  it('wrong turn -> truncate to divergence', () =>
    expect(nextHint(p, sol, [0, 1, 4, 3])).toEqual({ truncateTo: 2, next: 2 }));
  it('only first cell correct', () => expect(nextHint(p, sol, [0, 3])).toEqual({ truncateTo: 1, next: 1 }));
  it('wrong first cell', () => expect(nextHint(p, sol, [4])).toEqual({ truncateTo: 0, next: 0 }));
  it('complete path -> next -1', () => expect(nextHint(p, sol, sol)).toEqual({ truncateTo: 9, next: -1 }));
});
