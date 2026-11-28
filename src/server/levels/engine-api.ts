/**
 * The subset of the engine API (src/games/path/engine) that the level pipeline uses.
 * Injected so tests can substitute a mock; the default is the real engine.
 */
import * as realEngine from '@/games/path/engine';

export type EngineApi = Pick<
  typeof realEngine,
  | 'validatePuzzleShape'
  | 'validateSolution'
  | 'countSolutions'
  | 'solve'
  | 'rate'
  | 'makeUnique'
  | 'canonicalHash'
  | 'createRng'
  | 'randomHamiltonianPath'
  | 'generateLevel'
>;

export const defaultEngine: EngineApi = realEngine;
