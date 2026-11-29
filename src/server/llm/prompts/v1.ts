/**
 * Prompt version v1 (stored as `prompt_version` on levels/attempts).
 * Two modes (PLAN §5.4): guided (we supply the Hamiltonian path) and freeform (model invents everything).
 */
import type { Difficulty } from '@/games/path/engine/types';
import type { ChatMessage } from '../provider';
import { candidateWalls } from '../schema';
import { bandGuide } from '@/server/levels/bands';

/** v1.1: free-end rules (the path may continue past the last checkpoint). */
export const PROMPT_VERSION = 'v1.1';

const RULES = `Puzzle "Zip": an n x n grid. Numbered checkpoints 1..K sit on some cells; walls block movement between some orthogonally adjacent cells.
The player draws ONE path that starts on checkpoint 1, moves only up/down/left/right (never through a wall), visits EVERY cell exactly once and passes the checkpoints in increasing order.
IMPORTANT: the path does NOT have to stop on checkpoint K. After reaching K it may keep going through any cells still unvisited, so ANY full path that covers every cell with checkpoints in order is accepted.
A good level has EXACTLY ONE such path. Put checkpoint K on the path's last cell and make sure no route can pass through K and finish elsewhere (e.g. K in a corner or dead end, or walls that stop the path continuing past K). Coordinates are (row, col), 0-based, row 0 = top.`;

export const SYSTEM_PROMPT = `You are a careful puzzle designer for "Zip"-style path puzzles. You reply with a single JSON object only, no prose.`;

const DIFFICULTY_TIPS: Record<Difficulty, string> = {
  easy: 'Easy: many checkpoints spread evenly along the path (roughly every 3-4 steps), so almost every move is forced. Few or no walls.',
  medium: 'Medium: moderate checkpoint spacing (roughly every 4-6 steps) with some longer gaps; a few walls that block tempting shortcuts.',
  hard: 'Hard: few checkpoints with long, uneven gaps (6-10 steps), placed away from corners and path turns so the route is not obvious. Use very few walls: every wall forces moves and makes it easier.',
};

/** Compact grid where each cell shows its 1-based step number on the path. */
export function renderStepGrid(size: number, path: number[]): string {
  const step = new Array<number>(size * size);
  path.forEach((cell, i) => (step[cell] = i + 1));
  const w = String(size * size).length + 1;
  const head = '    ' + Array.from({ length: size }, (_, c) => `c${c}`.padStart(w)).join('');
  const rows = Array.from({ length: size }, (_, r) => `r${r}`.padEnd(4) + Array.from({ length: size }, (_, c) => String(step[r * size + c]).padStart(w)).join(''));
  return [head, ...rows].join('\n');
}

export interface GuidedPromptInput {
  size: number;
  difficulty: Difficulty;
  path: number[];
}

export function buildGuidedMessages({ size, difficulty, path }: GuidedPromptInput): ChatMessage[] {
  const n = size * size;
  const g = bandGuide(size, difficulty);
  const rc = (i: number) => `(${Math.floor(i / size)},${i % size})`;
  const step = new Array<number>(n);
  path.forEach((cell, i) => (step[cell] = i + 1));
  const cands = candidateWalls(size, path)
    .map((c) => `${c.id}:${rc(c.a)}|${rc(c.b)} s${step[c.a]}|s${step[c.b]}`)
    .join('\n');
  const user = `${RULES}

TASK: design a ${difficulty.toUpperCase()} ${size}x${size} level on this FIXED solution path. Each cell shows its step number (1..${n}) along the path:
${renderStepGrid(size, path)}

You choose:
1. checkpoints: which STEP numbers become the numbered checkpoints, ascending. Must include 1 and ${n}. Target count for ${difficulty}: ${g.checkpoints[0]}-${g.checkpoints[1]} (including both ends).
2. walls: ids from this list of edges the path never crosses (blocking them never breaks the solution). Target ${g.promptWalls[0]}-${g.promptWalls[1]} walls (the validator adds walls itself if uniqueness needs them; extra walls make the level EASIER). Format id:cellA|cellB stepA|stepB
${cands}

Goal: the path above should be the ONLY solution and the level should feel ${difficulty} (${g.logic}).
${DIFFICULTY_TIPS[difficulty]}
A wall is most useful between two cells whose step numbers are far apart but that are adjacent on the grid (it removes a shortcut). Do not put two consecutive steps both as checkpoints except 1 and ${n} if needed.

Reply with JSON only: {"difficulty":"${difficulty}","checkpoints":[1,...,${n}],"walls":[ids]}`;
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: user },
  ];
}

export interface FreeformPromptInput {
  size: number;
  difficulty: Difficulty;
  /** Optional accepted examples rendered compactly (rotated by caller). */
  examples?: { checkpoints: number[]; walls: [number, number][]; size: number }[];
}

export function buildFreeformMessages({ size, difficulty, examples }: FreeformPromptInput): ChatMessage[] {
  const n = size * size;
  const g = bandGuide(size, difficulty);
  const rcs = (i: number, s: number) => `[${Math.floor(i / s)},${i % s}]`;
  const ex = (examples ?? [])
    .slice(0, 2)
    .map((e) => `example (do not copy): checkpoints ${e.checkpoints.map((c) => rcs(c, e.size)).join(',')}; walls ${e.walls.map(([a, b]) => `[${rcs(a, e.size)},${rcs(b, e.size)}]`).join(',')}`)
    .join('\n');
  const user = `${RULES}

TASK: invent a ${difficulty.toUpperCase()} ${size}x${size} level.
Method: first build a solution path covering all ${n} cells. Do NOT use a plain row-by-row snake or a plain spiral: add detours, U-turns and column runs so the route is irregular; check that every consecutive pair of cells differs by exactly 1 in row OR col and that no cell repeats. Then choose checkpoints ON that path (in path order; first = path start, last = path end) and walls on edges the path never crosses.
Targets for ${difficulty}: ${g.checkpoints[0]}-${g.checkpoints[1]} checkpoints, ${g.promptWalls[0]}-${g.promptWalls[1]} walls, ${g.logic}.
${DIFFICULTY_TIPS[difficulty]}
${ex}
Reply with JSON only:
{"size":${size},"difficulty":"${difficulty}","solution":[[r,c], ... all ${n} cells in order],"checkpoints":[[r,c], ... in order],"walls":[[[r,c],[r,c]], ...]}`;
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: user },
  ];
}

/** Retry message carrying the gate's specific feedback. */
export function buildFeedbackMessage(feedback: string[]): ChatMessage {
  return {
    role: 'user',
    content: `The validator rejected your answer:\n${feedback.map((f) => `- ${f}`).join('\n')}\nFix exactly these problems and reply with the complete corrected JSON object only.`,
  };
}
