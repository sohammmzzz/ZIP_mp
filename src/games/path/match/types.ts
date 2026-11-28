/**
 * Client-facing shapes for the realtime race (PLAN §2.7, §8.3). Shared by route handlers
 * (src/server/match/**) and the browser (match store, views). Times are epoch ms in the
 * SERVER clock domain (compare with `serverNow()` from lib/clock).
 */
import type { Puzzle } from '@/games/path/engine';
import type { MatchDifficulty, MatchStatus, RoundResultStatus, RoundStatus, DifficultyDb } from '@/lib/db/types';
import type { PublicProfile } from '@/lib/db/mappers';

export type { MatchDifficulty, MatchStatus, RoundResultStatus, RoundStatus, DifficultyDb, PublicProfile };

export interface ResultView {
  userId: string;
  status: RoundResultStatus;
  /** finish time incl. hint penalties (null unless finished) */
  timeMs: number | null;
  rawTimeMs: number | null;
  backtracks: number;
  hintsUsed: number;
  score: number;
}

export interface RoundView {
  id: string;
  number: number;
  difficulty: DifficultyDb;
  status: RoundStatus;
  startsAt: number;
  deadlineAt: number;
  firstFinishedAt: number | null;
  winnerId: string | null;
  resolvedAt: number | null;
  me: ResultView | null;
  partner: ResultView | null;
}

export interface MatchView {
  id: string;
  status: MatchStatus;
  createdBy: string;
  opponentId: string;
  /** true when the signed-in player created the match (sent the invite). */
  isCreator: boolean;
  gridSize: 6 | 7;
  difficulty: MatchDifficulty;
  totalRounds: number;
  currentRound: number;
  ready: { me: boolean; partner: boolean };
  score: { me: number; partner: number };
  winnerId: string | null;
  inviteExpiresAt: number;
  createdAt: number;
  startedAt: number | null;
  endedAt: number | null;
  updatedAt: number;
}

export interface CurrentPuzzle {
  roundId: string;
  levelCode: string | null;
  puzzle: Puzzle;
}

export interface MatchConfig {
  hintPenaltySeconds: number;
  timeCapSeconds: number;
}

/** GET /api/matches/[id] */
export interface MatchSnapshot {
  serverNow: number;
  me: PublicProfile;
  partner: PublicProfile;
  match: MatchView;
  rounds: RoundView[];
  /** The current round's puzzle (no solution), present only from starts_at − 300ms. */
  current: CurrentPuzzle | null;
  config: MatchConfig;
}

/** POST /api/matches */
export interface CreateMatchBody {
  gridSize: 6 | 7;
  difficulty: MatchDifficulty;
  totalRounds: number;
}
export interface CreateMatchResponse {
  matchId: string;
  url: string;
  /** set when there aren't enough unseen levels and some will repeat (PLAN §2.6) */
  notice: string | null;
}

/** POST /api/matches/[id]/ready */
export interface ReadyResponse {
  status: MatchStatus;
  currentRound: number;
  bothReady: boolean;
  round: { id: string; number: number; startsAt: number; deadlineAt: number } | null;
}

/** POST /api/rounds/[id]/finish */
export interface FinishResponse {
  status: RoundResultStatus;
  timeMs: number | null;
  rawTimeMs: number | null;
  hintsUsed: number;
  already: boolean;
  roundResolved: boolean;
}

/** POST /api/rounds/[id]/hint */
export interface HintResponse {
  truncateTo: number;
  next: number;
  hintsUsed: number;
}

/** GET /api/rounds/[id]/puzzle */
export interface PuzzleResponse {
  roundId: string;
  levelCode: string | null;
  puzzle: Puzzle;
  startsAt: number;
  serverNow: number;
}

/** Broadcast payloads on the private channel `match:{id}`. */
export type MatchBroadcast =
  | { event: 'progress'; payload: { userId: string; roundId: string; pct: number } }
  | { event: 'ready'; payload: { userId: string; round: number } }
  | { event: 'poke'; payload: { userId: string; emoji: string } };

export const POKE_EMOJIS = ['💗', '😮', '😂', '🔥', '🫶'] as const;
