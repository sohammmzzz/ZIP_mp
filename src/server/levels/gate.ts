/**
 * Deterministic gate (PLAN §5.5). The model proposes, the engine decides.
 *
 *  parse → zod → convert → validatePuzzleShape → claimed solution valid? else solve
 *  → countSolutions(limit 2) → >1 ⇒ makeUnique (repair) → rate → band check / relabel → dedupe (canonicalHash)
 */
import type { Difficulty, LevelMetrics, Puzzle, Solution, Wall } from '@/games/path/engine/types';
import {
  convertFreeform,
  convertGuided,
  extractJson,
  formatZodError,
  freeformOutputSchema,
  guidedOutputSchema,
  type Proposal,
} from '@/server/llm/schema';
import { bandGuide } from './bands';
import { defaultEngine, type EngineApi } from './engine-api';

export type GenMode = 'guided' | 'freeform';

export type GateRejection =
  | 'invalid_json'
  | 'invalid_schema'
  | 'invalid_path'
  | 'unsolvable'
  | 'non_unique'
  | 'out_of_band'
  | 'duplicate';

export type Repair =
  | { type: 'solution_replaced'; reason: string }
  | { type: 'make_unique'; added: Wall[]; addedCheckpoints: number[]; checkpointsBefore: number; checkpointsAfter: number }
  | { type: 'normalised'; notes: string[] };

export interface AcceptedLevel {
  size: number;
  /** The ACTUAL band from the rater (may differ from requested if relabelled). */
  difficulty: Difficulty;
  requestedDifficulty: Difficulty;
  relabelled: boolean;
  puzzle: Puzzle;
  solution: Solution;
  metrics: LevelMetrics;
  canonicalHash: string;
  repairs: Repair[];
  /** true when any repair changed the puzzle or solution (source = 'llm_repaired'). */
  repaired: boolean;
}

export type GateOutcome =
  | { ok: true; level: AcceptedLevel }
  | {
      ok: false;
      outcome: GateRejection;
      /** machine-readable detail */
      detail: string;
      /** human/model-readable feedback lines for the retry prompt */
      feedback: string[];
      metrics?: LevelMetrics;
      canonicalHash?: string;
    };

export interface GateInput {
  text: string;
  mode: GenMode;
  size: number;
  difficulty: Difficulty;
  /** guided mode: the skeleton path (cell indices) given to the model */
  guidedPath?: number[];
  /** Return true if a level with this canonical hash already exists. */
  isDuplicate?: (hash: string) => boolean | Promise<boolean>;
  /** Whether a level rated into another band may be filed there. Default: always. */
  allowRelabel?: (band: Difficulty) => boolean | Promise<boolean>;
  engine?: EngineApi;
  /** solver node budget for countSolutions */
  solverBudget?: number;
}

const rcs = (size: number, i: number) => `(${Math.floor(i / size)},${i % size})`;

function reject(outcome: GateRejection, detail: string, feedback: string[] = [detail], extra: Partial<Extract<GateOutcome, { ok: false }>> = {}): GateOutcome {
  return { ok: false, outcome, detail, feedback, ...extra };
}

export function parseProposal(input: Pick<GateInput, 'text' | 'mode' | 'size' | 'guidedPath'>):
  | { ok: true; proposal: Proposal }
  | { ok: false; outcome: 'invalid_json' | 'invalid_schema'; detail: string } {
  const raw = extractJson(input.text);
  if (raw === null) return { ok: false, outcome: 'invalid_json', detail: 'no parsable JSON object found in the reply' };
  if (input.mode === 'guided') {
    if (!input.guidedPath) throw new Error('guidedPath is required in guided mode');
    const p = guidedOutputSchema.safeParse(raw);
    if (!p.success) return { ok: false, outcome: 'invalid_schema', detail: formatZodError(p.error) };
    const c = convertGuided(p.data, input.size, input.guidedPath);
    return c.ok ? c : { ok: false, outcome: 'invalid_schema', detail: c.error };
  }
  const p = freeformOutputSchema.safeParse(raw);
  if (!p.success) return { ok: false, outcome: 'invalid_schema', detail: formatZodError(p.error) };
  const c = convertFreeform(p.data, input.size);
  return c.ok ? c : { ok: false, outcome: 'invalid_schema', detail: c.error };
}

/** Explain a bad path in model-friendly coordinates. */
function describePathError(size: number, path: number[], reason: string, atStep?: number): string {
  const n = size * size;
  const seen = new Set<number>();
  for (let i = 0; i < path.length; i++) {
    if (seen.has(path[i])) return `solution step ${i} enters cell ${rcs(size, path[i])} a second time`;
    seen.add(path[i]);
    if (i > 0) {
      const a = path[i - 1];
      const b = path[i];
      const manhattan = Math.abs(Math.floor(a / size) - Math.floor(b / size)) + Math.abs((a % size) - (b % size));
      if (manhattan !== 1) return `solution step ${i}: ${rcs(size, a)} -> ${rcs(size, b)} is not a move to an adjacent cell`;
    }
  }
  if (path.length !== n) {
    const missing = Array.from({ length: n }, (_, i) => i).filter((i) => !seen.has(i));
    return `solution has ${path.length} cells but must cover all ${n}; missing ${missing.slice(0, 6).map((i) => rcs(size, i)).join(' ')}`;
  }
  return `solution invalid: ${reason}${atStep !== undefined ? ` at step ${atStep}` : ''}`;
}

export async function runGate(input: GateInput): Promise<GateOutcome> {
  const engine = input.engine ?? defaultEngine;
  const { size, difficulty } = input;
  const parsed = parseProposal(input);
  if (!parsed.ok) {
    const fb =
      parsed.outcome === 'invalid_json'
        ? ['Your reply did not contain a valid JSON object. Reply with the JSON object only.']
        : [`JSON does not match the required format: ${parsed.detail}`];
    return reject(parsed.outcome, parsed.detail, fb);
  }
  const prop = parsed.proposal;
  let puzzle = prop.puzzle;
  const repairs: Repair[] = [];
  if (prop.notes.length) repairs.push({ type: 'normalised', notes: prop.notes });

  const shape = engine.validatePuzzleShape(puzzle);
  if (!shape.ok) return reject('invalid_schema', `shape: ${shape.reason}`, [`Puzzle structure is invalid: ${shape.reason}`]);

  // ── solution ──
  const claimed = engine.validateSolution(puzzle, prop.claimedSolution);
  let pathError: string | undefined;
  if (!claimed.ok) pathError = describePathError(size, prop.claimedSolution, claimed.reason, claimed.atStep);

  const cs = engine.countSolutions(puzzle, 2, input.solverBudget);
  if (cs.count === 0 && !claimed.ok) {
    if (cs.exhausted) return reject('unsolvable', 'solver budget exceeded', [pathError ?? 'solution invalid', 'The puzzle is too open for the solver to verify; add checkpoints or walls.']);
    if (pathError) return reject('invalid_path', pathError, [pathError, 'Also, the puzzle as given has no valid solution at all.']);
    return reject('unsolvable', 'no solution', ['The puzzle has no solution; checkpoints or walls contradict each other.']);
  }
  let solution: Solution = claimed.ok ? prop.claimedSolution : (cs.first as Solution);
  if (!claimed.ok) repairs.push({ type: 'solution_replaced', reason: pathError ?? claimed.reason });

  if (cs.count >= 2 || cs.exhausted) {
    const before = puzzle.checkpoints.length;
    const maxTotalWalls = Math.max(bandGuide(size, difficulty).walls[1], puzzle.walls.length);
    const mu = engine.makeUnique(puzzle, solution, { maxTotalWalls, budget: input.solverBudget });
    if (!mu.ok) {
      const fb = ['The puzzle has 2 or more solutions and could not be repaired; add checkpoints or walls that remove alternative routes.'];
      return reject('non_unique', 'make_unique failed', fb);
    }
    const check = engine.countSolutions(mu.puzzle, 2, input.solverBudget);
    if (check.count !== 1 || check.exhausted) return reject('non_unique', `after repair count=${check.count} exhausted=${check.exhausted}`, ['The puzzle has multiple solutions; add walls or checkpoints.']);
    puzzle = mu.puzzle;
    repairs.push({ type: 'make_unique', added: mu.added, addedCheckpoints: mu.addedCheckpoints, checkpointsBefore: before, checkpointsAfter: puzzle.checkpoints.length });
    if (engine.validateSolution(puzzle, solution).ok === false) solution = check.first ?? solution;
  }

  // ── rate ──
  const metrics = engine.rate(puzzle, solution);
  const band = metrics.band;
  let relabelled = false;
  if (band !== difficulty) {
    const allowed = input.allowRelabel ? await input.allowRelabel(band) : true;
    if (!allowed) {
      const g = bandGuide(size, difficulty);
      const dir =
        rank(band) < rank(difficulty)
          ? `make it harder: use fewer checkpoints (${g.checkpoints[0]}-${g.checkpoints[1]}) with longer gaps between them`
          : `make it easier: use more checkpoints (${g.checkpoints[0]}-${g.checkpoints[1]}) spaced more evenly`;
      const fb = [`Rated ${band} (logic ${Math.round(metrics.logicRatio * 100)}%, ${metrics.guesses} guesses, ${metrics.checkpoints} checkpoints), but ${difficulty} was requested; ${dir}.`];
      return reject('out_of_band', `rated ${band}, wanted ${difficulty}`, fb, { metrics });
    }
    relabelled = true;
  }

  // ── dedupe ──
  const canonicalHash = engine.canonicalHash(puzzle);
  if (input.isDuplicate && (await input.isDuplicate(canonicalHash))) {
    return reject('duplicate', `duplicate of existing level ${canonicalHash}`, ['This level duplicates an existing one (possibly rotated/mirrored); choose different checkpoints and walls.'], { metrics, canonicalHash });
  }

  return {
    ok: true,
    level: {
      size,
      difficulty: band,
      requestedDifficulty: difficulty,
      relabelled,
      puzzle,
      solution,
      metrics: relabelled ? { ...metrics, band } : metrics,
      canonicalHash,
      repairs,
      repaired: repairs.some((r) => r.type !== 'normalised'),
    },
  };
}

const rank = (d: Difficulty) => (d === 'easy' ? 0 : d === 'medium' ? 1 : 2);
