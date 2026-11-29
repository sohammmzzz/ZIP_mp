import { describe, expect, it } from 'vitest';
import type { Puzzle } from '../../../src/games/path/engine';
import { nextHint, serpentine } from '../../../src/games/path/engine';

const sol = serpentine(3); // 0,1,2,5,4,3,6,7,8
const p: Puzzle = { size: 3, checkpoints: [0, 8], walls: [] };

describe('nextHint', () => {
  it('empty path -> start cell', () => expect(nextHint(p, sol, [])).toEqual({ truncateTo: 0, next: 0 }));
  it('correct prefix -> continue', () => expect(nextHint(p, sol, [0, 1, 2])).toEqual({ truncateTo: 3, next: 5 }));
  it('a different but still-solvable line is kept (not forced onto the stored solution)', () => {
    // 0,1,4,3 can finish as 6,7,8,5,2 (free end), so the hint keeps it and continues.
    expect(nextHint(p, sol, [0, 1, 4, 3])).toEqual({ truncateTo: 4, next: 6 });
  });
  it("alternative route: continues the player's own route", () => {
    const alt = [0, 3, 6, 7, 4, 1, 2, 5]; // then 8
    expect(nextHint(p, sol, alt)).toEqual({ truncateTo: 8, next: 8 });
  });
  it('dead line -> truncate to the longest prefix that can still finish', () => {
    const dead = [0, 1, 2, 5, 4, 7]; // 3 and 6 stranded with 8: 7->6->3 leaves 8 unreachable; 7->8 leaves 3,6
    const h = nextHint(p, sol, dead);
    expect(h.truncateTo).toBeLessThan(dead.length);
    expect(h.truncateTo).toBeGreaterThanOrEqual(1);
  });
  it('wrong first cell', () => expect(nextHint(p, sol, [4])).toEqual({ truncateTo: 0, next: 0 }));
  it('complete path -> next -1', () => expect(nextHint(p, sol, sol)).toEqual({ truncateTo: 9, next: -1 }));
});
