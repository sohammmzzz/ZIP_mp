/**
 * Model output schemas (zod for validation, plain JSON Schema for provider structured output).
 *
 * Representation choices (models are far more reliable with these than with move strings / flat indices):
 *  - freeform: cells as [row, col] pairs (0-based). solution = every cell in order, checkpoints = cells in order,
 *    walls = [[r,c],[r,c]] pairs of orthogonally adjacent cells.
 *  - guided: the path is given by us, with every cell labelled by its 1-based step number. The model picks
 *    checkpoint STEP numbers (1 .. n²) and wall ids from a list of candidate edges the path does not use.
 *    This turns the task into pure selection, which removes coordinate errors.
 *
 * Keep JSON Schemas simple for Groq strict mode: no unions, every field required, additionalProperties:false.
 */
import { z } from 'zod';
import type { Difficulty, Puzzle, Wall } from '@/games/path/engine/types';

const difficulty = z.enum(['easy', 'medium', 'hard']);
const int = z.number().int();
const cell = z.array(int).length(2);

export const freeformOutputSchema = z.object({
  size: int.min(3).max(9),
  difficulty,
  solution: z.array(cell).min(4).max(81),
  checkpoints: z.array(cell).min(2).max(40),
  walls: z.array(z.array(cell).length(2)).max(60),
});
export type FreeformOutput = z.infer<typeof freeformOutputSchema>;

export const guidedOutputSchema = z.object({
  difficulty,
  /** 1-based step numbers along the given path, ascending; must include 1 and n². */
  checkpoints: z.array(int).min(2).max(40),
  /** ids of candidate wall edges (from the list in the prompt). */
  walls: z.array(int).max(60),
});
export type GuidedOutput = z.infer<typeof guidedOutputSchema>;

const cellJs = { type: 'array', items: { type: 'integer' } };

export const FREEFORM_JSON_SCHEMA = {
  name: 'zip_level_freeform',
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['size', 'difficulty', 'solution', 'checkpoints', 'walls'],
    properties: {
      size: { type: 'integer' },
      difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
      solution: { type: 'array', items: cellJs },
      checkpoints: { type: 'array', items: cellJs },
      walls: { type: 'array', items: { type: 'array', items: cellJs } },
    },
  } as Record<string, unknown>,
};

export const GUIDED_JSON_SCHEMA = {
  name: 'zip_level_guided',
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['difficulty', 'checkpoints', 'walls'],
    properties: {
      difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
      checkpoints: { type: 'array', items: { type: 'integer' } },
      walls: { type: 'array', items: { type: 'integer' } },
    },
  } as Record<string, unknown>,
};

// ── JSON extraction ───────────────────────────────────────────────────────────

/**
 * Defensive JSON extraction: strips <think>…</think> blocks and ``` fences, then parses the first
 * balanced top-level JSON object. Returns null if none parses.
 */
export function extractJson(text: string): unknown | null {
  if (!text) return null;
  let s = text.replace(/<think>[\s\S]*?<\/think>/gi, '');
  // unterminated think block: drop everything up to the closing tag if present, else keep
  s = s.replace(/^[\s\S]*<\/think>/i, '');
  const fence = s.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  const candidates: string[] = [];
  if (fence) candidates.push(fence[1]);
  candidates.push(s);
  for (const c of candidates) {
    const t = c.trim();
    try {
      const v = JSON.parse(t);
      if (v && typeof v === 'object' && !Array.isArray(v)) return v;
    } catch {
      /* fall through */
    }
    const obj = firstBalancedObject(t);
    if (obj !== null) return obj;
  }
  return null;
}

function firstBalancedObject(s: string): unknown | null {
  for (let start = s.indexOf('{'); start !== -1; start = s.indexOf('{', start + 1)) {
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < s.length; i++) {
      const ch = s[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          const chunk = s.slice(start, i + 1);
          try {
            return JSON.parse(chunk);
          } catch {
            try {
              return JSON.parse(chunk.replace(/,\s*([}\]])/g, '$1')); // trailing commas
            } catch {
              break;
            }
          }
        }
      }
    }
  }
  return null;
}

// ── Conversion to engine types ────────────────────────────────────────────────

export interface Proposal {
  size: number;
  claimedDifficulty: Difficulty;
  puzzle: Puzzle;
  /** Claimed full solution (cell indices) — may be invalid in freeform mode. */
  claimedSolution: number[];
  notes: string[];
}

export type ConvertResult = { ok: true; proposal: Proposal } | { ok: false; error: string };

const toIdx = (size: number, rc: number[]) => rc[0] * size + rc[1];
const inBounds = (size: number, rc: number[]) => rc[0] >= 0 && rc[0] < size && rc[1] >= 0 && rc[1] < size;
const fmt = (rc: number[]) => `(${rc[0]},${rc[1]})`;

function normWalls(walls: Wall[]): Wall[] {
  const seen = new Set<string>();
  const out: Wall[] = [];
  for (const [x, y] of walls) {
    const w: Wall = x < y ? [x, y] : [y, x];
    const k = `${w[0]}-${w[1]}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push(w);
    }
  }
  return out.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
}

export function convertFreeform(o: FreeformOutput, expectedSize: number): ConvertResult {
  const size = expectedSize;
  const notes: string[] = [];
  if (o.size !== expectedSize) notes.push(`size ${o.size} != requested ${expectedSize}; using ${expectedSize}`);
  for (const [i, rc] of o.solution.entries()) if (!inBounds(size, rc)) return { ok: false, error: `solution[${i}] ${fmt(rc)} is outside the ${size}x${size} grid` };
  for (const [i, rc] of o.checkpoints.entries()) if (!inBounds(size, rc)) return { ok: false, error: `checkpoints[${i}] ${fmt(rc)} is outside the grid` };
  const walls: Wall[] = [];
  for (const [i, w] of o.walls.entries()) {
    const [a, b] = w;
    if (!inBounds(size, a) || !inBounds(size, b)) return { ok: false, error: `walls[${i}] ${fmt(a)}-${fmt(b)} is outside the grid` };
    if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) !== 1) return { ok: false, error: `walls[${i}] ${fmt(a)}-${fmt(b)}: cells are not orthogonally adjacent` };
    walls.push([toIdx(size, a), toIdx(size, b)]);
  }
  const checkpoints = o.checkpoints.map((rc) => toIdx(size, rc));
  if (new Set(checkpoints).size !== checkpoints.length) return { ok: false, error: 'checkpoints contain a repeated cell' };
  return {
    ok: true,
    proposal: {
      size,
      claimedDifficulty: o.difficulty,
      puzzle: { size, checkpoints, walls: normWalls(walls) },
      claimedSolution: o.solution.map((rc) => toIdx(size, rc)),
      notes,
    },
  };
}

/** A candidate wall: an edge between adjacent cells that the guided path does not traverse. */
export interface CandidateWall {
  id: number;
  a: number;
  b: number;
}

export function candidateWalls(size: number, path: number[]): CandidateWall[] {
  const used = new Set<string>();
  for (let i = 1; i < path.length; i++) {
    const a = Math.min(path[i - 1], path[i]);
    const b = Math.max(path[i - 1], path[i]);
    used.add(`${a}-${b}`);
  }
  const out: CandidateWall[] = [];
  for (let r = 0; r < size; r++)
    for (let c = 0; c < size; c++) {
      const a = r * size + c;
      for (const b of [c + 1 < size ? a + 1 : -1, r + 1 < size ? a + size : -1]) {
        if (b < 0 || used.has(`${a}-${b}`)) continue;
        out.push({ id: out.length + 1, a, b });
      }
    }
  return out;
}

export function convertGuided(o: GuidedOutput, size: number, path: number[]): ConvertResult {
  const n = size * size;
  const notes: string[] = [];
  const bad = o.checkpoints.find((s) => s < 1 || s > n);
  if (bad !== undefined) return { ok: false, error: `checkpoint step ${bad} is out of range 1..${n}` };
  const steps = [...new Set(o.checkpoints)].sort((x, y) => x - y);
  if (steps.length !== o.checkpoints.length) notes.push('removed repeated checkpoint steps');
  if (steps[0] !== 1) {
    steps.unshift(1);
    notes.push('added step 1 as the first checkpoint');
  }
  if (steps[steps.length - 1] !== n) {
    steps.push(n);
    notes.push(`added step ${n} as the last checkpoint`);
  }
  const cands = candidateWalls(size, path);
  const byId = new Map(cands.map((c) => [c.id, c]));
  const walls: Wall[] = [];
  for (const id of o.walls) {
    const c = byId.get(id);
    if (!c) return { ok: false, error: `wall id ${id} is not in the candidate list (valid ids 1..${cands.length})` };
    walls.push([c.a, c.b]);
  }
  return {
    ok: true,
    proposal: {
      size,
      claimedDifficulty: o.difficulty,
      puzzle: { size, checkpoints: steps.map((s) => path[s - 1]), walls: normWalls(walls) },
      claimedSolution: path.slice(),
      notes,
    },
  };
}

/** zod issues → one short line for retry feedback. */
export function formatZodError(err: z.ZodError): string {
  return err.issues
    .slice(0, 4)
    .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
    .join('; ');
}
