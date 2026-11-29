import { describe, expect, it } from 'vitest';
import * as engine from '@/games/path/engine';
import type { Difficulty } from '@/games/path/engine/types';
import { runGate } from '@/server/levels/gate';
import { candidateWalls } from '@/server/llm/schema';

const SIZE = 5;
const N = SIZE * SIZE;
const snake = engine.serpentine(SIZE); // row-by-row boustrophedon
const rc = (i: number) => [Math.floor(i / SIZE), i % SIZE];
const allSteps = Array.from({ length: N }, (_, i) => i + 1);
const otherBand = (d: Difficulty): Difficulty => (d === 'hard' ? 'easy' : 'hard');

function bandOf(checkpointSteps: number[], path = snake) {
  const puzzle = { size: SIZE, checkpoints: checkpointSteps.map((s) => path[s - 1]), walls: [] as [number, number][] };
  return engine.rate(puzzle, path).band;
}

function freeform(solution: number[], checkpoints: number[], walls: [number, number][] = [], difficulty: Difficulty = 'easy') {
  return JSON.stringify({
    size: SIZE,
    difficulty,
    solution: solution.map(rc),
    checkpoints: checkpoints.map(rc),
    walls: walls.map(([a, b]) => [rc(a), rc(b)]),
  });
}

describe('gate', () => {
  it('accepts a valid unique guided level without repairs', async () => {
    const band = bandOf(allSteps);
    const out = await runGate({
      text: JSON.stringify({ difficulty: band, checkpoints: allSteps, walls: [] }),
      mode: 'guided',
      size: SIZE,
      difficulty: band,
      guidedPath: snake,
      allowRelabel: () => false,
    });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.level.repaired).toBe(false);
    expect(out.level.relabelled).toBe(false);
    expect(out.level.solution).toEqual(snake);
    expect(engine.validateSolution(out.level.puzzle, out.level.solution).ok).toBe(true);
    expect(out.level.canonicalHash).toBe(engine.canonicalHash(out.level.puzzle));
  });

  it('rejects broken JSON as invalid_json with feedback', async () => {
    const out = await runGate({ text: '{"difficulty": "easy", "checkpoints": [1, 2', mode: 'guided', size: SIZE, difficulty: 'easy', guidedPath: snake });
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.outcome).toBe('invalid_json');
    expect(out.feedback.length).toBeGreaterThan(0);
  });

  it('rejects schema violations (wrong types, unknown wall id, non-adjacent wall)', async () => {
    const a = await runGate({ text: '{"difficulty":"easy","checkpoints":"1,25","walls":[]}', mode: 'guided', size: SIZE, difficulty: 'easy', guidedPath: snake });
    expect(!a.ok && a.outcome).toBe('invalid_schema');
    const b = await runGate({ text: JSON.stringify({ difficulty: 'easy', checkpoints: allSteps, walls: [999] }), mode: 'guided', size: SIZE, difficulty: 'easy', guidedPath: snake });
    expect(!b.ok && b.outcome).toBe('invalid_schema');
    const c = await runGate({ text: freeform(snake, snake, [[0, 6]]), mode: 'freeform', size: SIZE, difficulty: 'easy' });
    expect(!c.ok && c.outcome).toBe('invalid_schema');
    if (!c.ok) expect(c.detail).toMatch(/not orthogonally adjacent/);
  });

  it('bad claimed path but uniquely solvable puzzle → accepted with the solver solution (repaired)', async () => {
    const broken = snake.slice();
    [broken[3], broken[7]] = [broken[7], broken[3]];
    const out = await runGate({ text: freeform(broken, snake), mode: 'freeform', size: SIZE, difficulty: 'easy', allowRelabel: () => true });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.level.repaired).toBe(true);
    expect(out.level.repairs.some((r) => r.type === 'solution_replaced')).toBe(true);
    expect(out.level.solution).toEqual(snake);
  });

  it('bad path and unsolvable puzzle → invalid_path with a coordinate-level explanation', async () => {
    const broken = snake.slice(0, N - 1).concat(snake[0]); // repeats the first cell
    // start on the minority colour of the 5x5 board (a 25-cell path must start on the majority colour) → no solution
    const out = await runGate({ text: freeform(broken, [1, 0]), mode: 'freeform', size: SIZE, difficulty: 'easy' });
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(['invalid_path', 'unsolvable']).toContain(out.outcome);
    expect(out.feedback.join(' ')).toMatch(/second time|no valid solution|no solution/);
  });

  it('multiple solutions → repaired by makeUnique', async () => {
    const before = engine.countSolutions({ size: SIZE, checkpoints: [snake[0], snake[N - 1]], walls: [] }, 2);
    expect(before.count).toBe(2);
    const out = await runGate({ text: freeform(snake, [snake[0], snake[N - 1]]), mode: 'freeform', size: SIZE, difficulty: 'hard', allowRelabel: () => true });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.level.repaired).toBe(true);
    const mu = out.level.repairs.find((r) => r.type === 'make_unique');
    expect(mu).toBeDefined();
    const after = engine.countSolutions(out.level.puzzle, 2);
    expect(after.count).toBe(1);
    expect(after.exhausted).toBe(false);
    expect(engine.validateSolution(out.level.puzzle, out.level.solution).ok).toBe(true);
  });

  it('out-of-band: rejected with feedback when relabel not allowed, relabelled to the actual band otherwise', async () => {
    const band = bandOf(allSteps);
    const wanted = otherBand(band);
    const text = JSON.stringify({ difficulty: wanted, checkpoints: allSteps, walls: [] });
    const rej = await runGate({ text, mode: 'guided', size: SIZE, difficulty: wanted, guidedPath: snake, allowRelabel: () => false });
    expect(rej.ok).toBe(false);
    if (!rej.ok) {
      expect(rej.outcome).toBe('out_of_band');
      expect(rej.metrics?.band).toBe(band);
      expect(rej.feedback[0]).toMatch(new RegExp(`Rated ${band}`));
    }
    const rel = await runGate({ text, mode: 'guided', size: SIZE, difficulty: wanted, guidedPath: snake, allowRelabel: (b) => b === band });
    expect(rel.ok).toBe(true);
    if (rel.ok) {
      expect(rel.level.relabelled).toBe(true);
      expect(rel.level.difficulty).toBe(band);
      expect(rel.level.requestedDifficulty).toBe(wanted);
    }
  });

  it('duplicate (including a mirrored copy) → duplicate', async () => {
    const band = bandOf(allSteps);
    const seen = new Set<string>();
    const first = await runGate({ text: JSON.stringify({ difficulty: band, checkpoints: allSteps, walls: [] }), mode: 'guided', size: SIZE, difficulty: band, guidedPath: snake, isDuplicate: (h) => seen.has(h) });
    expect(first.ok).toBe(true);
    if (first.ok) seen.add(first.level.canonicalHash);
    // mirror the path left↔right: same puzzle up to symmetry
    const mirrored = snake.map((i) => Math.floor(i / SIZE) * SIZE + (SIZE - 1 - (i % SIZE)));
    const dup = await runGate({ text: JSON.stringify({ difficulty: band, checkpoints: allSteps, walls: [] }), mode: 'guided', size: SIZE, difficulty: band, guidedPath: mirrored, isDuplicate: (h) => seen.has(h) });
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.outcome).toBe('duplicate');
  });

  it('guided: adds missing endpoints and maps wall ids to non-path edges', async () => {
    const cands = candidateWalls(SIZE, snake);
    expect(cands.length).toBe(2 * SIZE * (SIZE - 1) - (N - 1));
    const out = await runGate({
      text: JSON.stringify({ difficulty: 'easy', checkpoints: allSteps.slice(1, -1), walls: [cands[0].id] }),
      mode: 'guided',
      size: SIZE,
      difficulty: 'easy',
      guidedPath: snake,
    });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.level.puzzle.checkpoints[0]).toBe(snake[0]);
    expect(out.level.puzzle.checkpoints.at(-1)).toBe(snake[N - 1]);
    expect(out.level.puzzle.walls).toContainEqual([cands[0].a, cands[0].b]);
    expect(out.level.repairs.some((r) => r.type === 'normalised')).toBe(true);
  });
});
