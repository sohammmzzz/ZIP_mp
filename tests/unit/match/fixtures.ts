import type { MatchRoundRow, MatchRow, RoundResultRow } from '@/lib/db/types';
import { toMatchView, toRoundView } from '@/games/path/match/mappers';
import type { MatchSnapshot, ResultView, RoundView } from '@/games/path/match/types';

export const ME = '11111111-1111-1111-1111-111111111111';
export const PARTNER = '22222222-2222-2222-2222-222222222222';
export const MATCH = '33333333-3333-3333-3333-333333333333';
export const T0 = Date.parse('2026-11-29T12:00:00.000Z');
export const iso = (ms: number) => new Date(ms).toISOString();

export function matchRow(p: Partial<MatchRow> = {}): MatchRow {
  return {
    id: MATCH,
    partnership_id: '44444444-4444-4444-4444-444444444444',
    game_key: 'path',
    created_by: ME,
    opponent_id: PARTNER,
    status: 'lobby',
    grid_size: 6,
    difficulty: 'medium',
    total_rounds: 2,
    current_round: 0,
    ready: [],
    score_creator: 0,
    score_opponent: 0,
    winner_id: null,
    invite_expires_at: iso(T0 + 15 * 60_000),
    created_at: iso(T0),
    started_at: null,
    ended_at: null,
    updated_at: iso(T0),
    ...p,
  };
}

export function roundRow(n: number, p: Partial<MatchRoundRow> = {}): MatchRoundRow {
  const starts = T0 + n * 100_000;
  return {
    id: `r${n}000000-0000-0000-0000-000000000000`,
    match_id: MATCH,
    round_number: n,
    level_id: 'level',
    difficulty: 'medium',
    starts_at: iso(starts),
    deadline_at: iso(starts + 600_000),
    first_finished_at: null,
    status: 'live',
    winner_id: null,
    resolved_at: null,
    ...p,
  };
}

export function resultRow(roundId: string, userId: string, p: Partial<RoundResultRow> = {}): RoundResultRow {
  return {
    round_id: roundId,
    user_id: userId,
    status: 'solving',
    finished_at: null,
    time_ms: null,
    raw_time_ms: null,
    backtracks: 0,
    hints_used: 0,
    score: 0,
    ...p,
  };
}

export function snapshot(m: MatchRow, rounds: MatchRoundRow[] = [], results: RoundResultRow[] = [], meId = ME): MatchSnapshot {
  const partnerId = m.created_by === meId ? m.opponent_id : m.created_by;
  return {
    serverNow: T0,
    me: { id: meId, username: 'me', displayName: 'me', emoji: '🌙', timezone: 'UTC' },
    partner: { id: partnerId, username: 'arya', displayName: 'Arya', emoji: '🍓', timezone: 'UTC' },
    match: toMatchView(m, meId),
    rounds: rounds.map((r) => toRoundView(r, results, meId, partnerId)),
    current: null,
    config: { hintPenaltySeconds: 15, timeCapSeconds: 600 },
  };
}

export function result(userId: string, p: Partial<ResultView> = {}): ResultView {
  return { userId, status: 'finished', timeMs: 40_000, rawTimeMs: 40_000, backtracks: 0, hintsUsed: 0, score: 0, ...p };
}

export function roundView(n: number, me: ResultView | null, partner: ResultView | null, p: Partial<RoundView> = {}): RoundView {
  return {
    id: `r${n}`,
    number: n,
    difficulty: 'medium',
    status: 'resolved',
    startsAt: T0,
    deadlineAt: T0 + 600_000,
    firstFinishedAt: null,
    winnerId: null,
    resolvedAt: T0 + 60_000,
    me,
    partner,
    ...p,
  };
}
