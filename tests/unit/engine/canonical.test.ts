import { describe, expect, it } from 'vitest';
import {
  canonicalHash,
  createRng,
  fnv1a64,
  generateLevel,
  symmetryMaps,
  transformPuzzle,
} from '../../../src/games/path/engine';

describe('fnv1a64', () => {
  it('matches reference vectors', () => {
    expect(fnv1a64('')).toBe('cbf29ce484222325');
    expect(fnv1a64('a')).toBe('af63dc4c8601ec8c');
    expect(fnv1a64('foobar')).toBe('85944171f73967e8');
  });
});

describe('canonicalHash', () => {
  const rng = createRng('canon');
  const levels = Array.from({ length: 30 }, (_, i) => generateLevel(i % 2 ? 6 : 7, 'medium', rng).puzzle);

  it('is identical across all 8 symmetries', () => {
    for (const p of levels) {
      const h = canonicalHash(p);
      expect(h).toMatch(/^[0-9a-f]{16}$/);
      for (const m of symmetryMaps(p.size)) expect(canonicalHash(transformPuzzle(p, m))).toBe(h);
      // wall order / orientation does not matter
      expect(canonicalHash({ ...p, walls: p.walls.map((w) => [w[1], w[0]] as [number, number]).reverse() })).toBe(h);
    }
  });

  it('differs between different puzzles', () => {
    const hashes = new Set(levels.map(canonicalHash));
    expect(hashes.size).toBe(levels.length);
  });

  it('treats reversed checkpoint order as a different puzzle', () => {
    const p = levels[0];
    expect(canonicalHash({ ...p, checkpoints: p.checkpoints.slice().reverse() })).not.toBe(canonicalHash(p));
  });

  it('changes when one wall changes', () => {
    const p = levels[1];
    expect(canonicalHash({ ...p, walls: p.walls.slice(1) })).not.toBe(canonicalHash(p));
  });

  it('symmetry maps are distinct permutations', () => {
    const maps = symmetryMaps(5).map((m) => Array.from(m).join(','));
    expect(new Set(maps).size).toBe(8);
  });
});
