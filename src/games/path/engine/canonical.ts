import type { Puzzle } from './types';

/** The 8 symmetries of the square as cell maps (r,c) -> (r',c'). */
export function symmetryMaps(size: number): Int16Array[] {
  const m = size - 1;
  const fns: ((r: number, c: number) => [number, number])[] = [
    (r, c) => [r, c],
    (r, c) => [c, m - r], // rot 90
    (r, c) => [m - r, m - c], // rot 180
    (r, c) => [m - c, r], // rot 270
    (r, c) => [r, m - c], // mirror vertical axis
    (r, c) => [m - r, c], // mirror horizontal axis
    (r, c) => [c, r], // main diagonal
    (r, c) => [m - c, m - r], // anti diagonal
  ];
  return fns.map((f) => {
    const map = new Int16Array(size * size);
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const [r2, c2] = f(r, c);
        map[r * size + c] = r2 * size + c2;
      }
    }
    return map;
  });
}

/** Applies a cell map to a puzzle (walls renormalised and sorted). */
export function transformPuzzle(puzzle: Puzzle, map: ArrayLike<number>): Puzzle {
  const walls = puzzle.walls
    .map((w) => {
      const a = map[w[0]];
      const b = map[w[1]];
      return (a < b ? [a, b] : [b, a]) as [number, number];
    })
    .sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  return { size: puzzle.size, checkpoints: puzzle.checkpoints.map((c) => map[c]), walls };
}

function serialize(p: Puzzle): string {
  const pad = (n: number) => (n < 10 ? '0' + n : String(n));
  return `${p.size}|${p.checkpoints.map(pad).join(',')}|${p.walls.map((w) => pad(w[0]) + pad(w[1])).join(',')}`;
}

/** Lexicographically smallest serialisation over the 8 symmetries (walls deduped). */
export function canonicalForm(puzzle: Puzzle): string {
  const dedup = new Map<string, [number, number]>();
  for (const w of puzzle.walls) {
    const a = Math.min(w[0], w[1]);
    const b = Math.max(w[0], w[1]);
    dedup.set(`${a}-${b}`, [a, b]);
  }
  const base: Puzzle = { size: puzzle.size, checkpoints: puzzle.checkpoints, walls: [...dedup.values()] };
  let best: string | null = null;
  for (const map of symmetryMaps(puzzle.size)) {
    const s = serialize(transformPuzzle(base, map));
    if (best === null || s < best) best = s;
  }
  return best as string;
}

/** FNV-1a 64-bit over the string's UTF-16 code units (low byte, then high byte if non-zero). 16 hex chars. */
export function fnv1a64(str: string): string {
  // 64-bit state as four 16-bit limbs (h3 most significant). Offset basis 0xcbf29ce484222325.
  let h0 = 0x2325;
  let h1 = 0x8422;
  let h2 = 0x9ce4;
  let h3 = 0xcbf2;
  const step = (byte: number) => {
    h0 ^= byte;
    // multiply by prime 0x100000001b3 = 2^40 + 0x1b3
    const t0 = h0 * 0x1b3;
    let t1 = h1 * 0x1b3;
    let t2 = h2 * 0x1b3 + (h0 << 8);
    const t3 = h3 * 0x1b3 + (h1 << 8);
    t1 += t0 >>> 16;
    h0 = t0 & 0xffff;
    t2 += t1 >>> 16;
    h1 = t1 & 0xffff;
    h3 = (t3 + (t2 >>> 16)) & 0xffff;
    h2 = t2 & 0xffff;
  };
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    step(code & 0xff);
    if (code > 0xff) step(code >>> 8);
  }
  const hex = (n: number) => n.toString(16).padStart(4, '0');
  return hex(h3) + hex(h2) + hex(h1) + hex(h0);
}

/**
 * Duplicate-detection hash, identical for a puzzle and all its 8 rotations/reflections.
 * Checkpoint order matters (reversing the numbering is a different puzzle).
 */
export function canonicalHash(puzzle: Puzzle): string {
  return fnv1a64(canonicalForm(puzzle));
}
