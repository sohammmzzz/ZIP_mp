/** Public engine API. Pure TypeScript; safe in browser, server and web workers. */
export * from './types';
export {
  neighbors,
  wallKey,
  isAdjacent,
  hasWall,
  wallSet,
  openAdjacency,
  allEdges,
  pathEdgeSet,
  normalizePuzzle,
  clonePuzzle,
  countTurns,
  inBounds,
  normWall,
  MIN_SIZE,
  MAX_SIZE,
} from './grid';
export { validatePuzzleShape, validateSolution, validatePartial } from './validate';
export { countSolutions, solve, isUnique, completeFrom, DEFAULT_SOLVER_BUDGET } from './solver';
export type { CountResult, CountOptions } from './solver';
export { rate, logicPass, bandForScore, bandRange, EASY_MAX, MEDIUM_MAX, GUESS_CAP } from './rater';
export type { LogicResult } from './rater';
export { makeUnique, promoteCheckpoint } from './repair';
export type { MakeUniqueOptions, MakeUniqueResult } from './repair';
export { canonicalHash, canonicalForm, fnv1a64, symmetryMaps, transformPuzzle } from './canonical';
export { nextHint, HINT_SOLVER_BUDGET } from './hint';
export { createRng, cyrb128, sfc32, randInt, randRange, shuffle } from './algo/rng';
export type { Rng } from './algo/rng';
export { randomHamiltonianPath, serpentine } from './algo/backbite';
export { generateLevel, generateCandidate, placeCheckpoints, difficultyParams } from './algo/generate';
export type { GenerateOptions, GeneratedLevel, DifficultyParams } from './algo/generate';
