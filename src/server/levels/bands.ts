import type { Difficulty } from '@/games/path/engine/types';

/** Prompt-facing guidance from PLAN §4.3. The engine's rater is the authority on the actual band. */
export interface BandGuide {
  checkpoints: [number, number];
  /** PLAN §4.3 wall range; walls[1] is the repair cap (makeUnique may add walls up to it, then promotes checkpoints). */
  walls: [number, number];
  /**
   * Wall count suggested to the model. Measured in the probe: walls make levels EASIER for the rater
   * (they force moves), so hard asks for few and lets the repair add only what uniqueness needs.
   */
  promptWalls: [number, number];
  logic: string;
}

export function bandGuide(size: number, d: Difficulty): BandGuide {
  const cp: Record<Difficulty, [number, number]> =
    size >= 7 ? { easy: [12, 14], medium: [9, 11], hard: [6, 8] } : { easy: [10, 12], medium: [7, 9], hard: [5, 7] };
  const walls: Record<Difficulty, [number, number]> = { easy: [0, 6], medium: [4, 10], hard: [6, 14] };
  const promptWalls: Record<Difficulty, [number, number]> = { easy: [0, 4], medium: [2, 6], hard: [0, 3] };
  const logic: Record<Difficulty, string> = {
    easy: 'almost every move forced by simple local logic',
    medium: 'most moves forced, a few spots need lookahead',
    hard: 'large open regions where the solver must plan ahead',
  };
  return { checkpoints: cp[d], walls: walls[d], promptWalls: promptWalls[d], logic: logic[d] };
}

export const DIFFICULTY_LETTER: Record<Difficulty, 'E' | 'M' | 'H'> = { easy: 'E', medium: 'M', hard: 'H' };
