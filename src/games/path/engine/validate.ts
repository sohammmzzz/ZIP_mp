import type { Puzzle, ValidationResult } from './types';
import { MAX_SIZE, MIN_SIZE, inBounds, isAdjacent, wallKey, wallSet } from './grid';

const OK: ValidationResult = { ok: true };
const fail = (reason: string, atStep?: number): ValidationResult =>
  atStep === undefined ? { ok: false, reason } : { ok: false, reason, atStep };

/**
 * Structural checks: size in 3..9, >= 2 distinct in-bounds checkpoints, every wall joins two
 * orthogonally adjacent in-bounds cells, no duplicate walls. Wall orientation (a<b) is not required
 * here; use `normalizePuzzle` to canonicalise.
 */
export function validatePuzzleShape(puzzle: Puzzle): ValidationResult {
  if (!puzzle || typeof puzzle !== 'object') return fail('puzzle is not an object');
  const { size, checkpoints, walls } = puzzle;
  if (!Number.isInteger(size) || size < MIN_SIZE || size > MAX_SIZE) {
    return fail(`size must be an integer in ${MIN_SIZE}..${MAX_SIZE}`);
  }
  if (!Array.isArray(checkpoints) || checkpoints.length < 2) {
    return fail('need at least 2 checkpoints');
  }
  if (checkpoints.length > size * size) return fail('too many checkpoints');
  const seen = new Set<number>();
  for (let i = 0; i < checkpoints.length; i++) {
    const c = checkpoints[i];
    if (!inBounds(size, c)) return fail(`checkpoint ${i + 1} out of bounds`);
    if (seen.has(c)) return fail(`checkpoint ${i + 1} duplicates another checkpoint`);
    seen.add(c);
  }
  if (!Array.isArray(walls)) return fail('walls must be an array');
  const ws = new Set<string>();
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (!Array.isArray(w) || w.length !== 2) return fail(`wall ${i} malformed`);
    if (!isAdjacent(size, w[0], w[1])) return fail(`wall ${i} does not join adjacent cells`);
    const k = wallKey(w[0], w[1]);
    if (ws.has(k)) return fail(`wall ${i} is a duplicate`);
    ws.add(k);
  }
  return OK;
}

function checkPrefix(puzzle: Puzzle, path: readonly number[], full: boolean): ValidationResult {
  const shape = validatePuzzleShape(puzzle);
  if (!shape.ok) return shape;
  if (!Array.isArray(path)) return fail('path is not an array');
  const { size, checkpoints } = puzzle;
  const total = size * size;
  if (path.length === 0) return full ? fail('path is empty', 0) : OK;
  if (path.length > total) return fail('path longer than the board', total);

  const cpIndex = new Map<number, number>();
  checkpoints.forEach((c, i) => cpIndex.set(c, i));
  const ws = wallSet(puzzle);
  const visited = new Uint8Array(total);
  let next = 0; // index of the next checkpoint to reach

  for (let i = 0; i < path.length; i++) {
    const c = path[i];
    if (!inBounds(size, c)) return fail('cell out of bounds', i);
    if (i === 0) {
      if (c !== checkpoints[0]) return fail('path must start on checkpoint 1', 0);
    } else {
      const p = path[i - 1];
      if (!isAdjacent(size, p, c)) return fail('cells are not orthogonally adjacent', i);
      if (ws.has(wallKey(p, c))) return fail('path crosses a wall', i);
    }
    if (visited[c]) return fail('cell visited twice', i);
    visited[c] = 1;
    const k = cpIndex.get(c);
    if (k !== undefined) {
      if (k !== next) return fail(`checkpoint ${k + 1} reached before checkpoint ${next + 1}`, i);
      next++;
    }
  }
  if (full) {
    if (path.length !== total) return fail('path does not cover every cell', path.length);
    if (next !== checkpoints.length) return fail('not every checkpoint was visited', path.length);
  }
  return OK;
}

/**
 * RULES (free end): the line starts on checkpoint 1, moves orthogonally without crossing walls,
 * never revisits a cell, passes the checkpoints in increasing order and covers every cell. It may
 * end on ANY cell once the last checkpoint has been passed (it does not have to end on it).
 */

/** Legal prefix: starts on checkpoint 1, adjacent wall-free steps, no revisits, checkpoints in order. */
export function validatePartial(puzzle: Puzzle, path: readonly number[]): ValidationResult {
  return checkPrefix(puzzle, path, false);
}

/** Complete, legal solution: a legal prefix that covers every cell (so every checkpoint, in order). */
export function validateSolution(puzzle: Puzzle, path: readonly number[]): ValidationResult {
  return checkPrefix(puzzle, path, true);
}
