/**
 * DB row → client view mappers (pure). Used by the snapshot route handler and by the browser
 * store when Postgres Changes deliver raw rows.
 */
import type { MatchRoundRow, MatchRow, RoundResultRow } from '@/lib/db/types';
import type { MatchView, ResultView, RoundView } from './types';

export const ts = (v: string | null | undefined): number | null => {
  if (!v) return null;
  const n = Date.parse(v);
  return Number.isFinite(n) ? n : null;
};

export function toResultView(r: RoundResultRow): ResultView {
  return {
    userId: r.user_id,
    status: r.status,
    timeMs: r.time_ms,
    rawTimeMs: r.raw_time_ms,
    backtracks: r.backtracks ?? 0,
    hintsUsed: r.hints_used ?? 0,
    score: r.score ?? 0,
  };
}

export function toMatchView(m: MatchRow, meId: string): MatchView {
  const isCreator = m.created_by === meId;
  const partnerId = isCreator ? m.opponent_id : m.created_by;
  const ready = Array.isArray(m.ready) ? m.ready : [];
  return {
    id: m.id,
    status: m.status,
    createdBy: m.created_by,
    opponentId: m.opponent_id,
    isCreator,
    gridSize: m.grid_size,
    difficulty: m.difficulty,
    totalRounds: m.total_rounds,
    currentRound: m.current_round,
    ready: { me: ready.includes(meId), partner: ready.includes(partnerId) },
    score: {
      me: isCreator ? m.score_creator : m.score_opponent,
      partner: isCreator ? m.score_opponent : m.score_creator,
    },
    winnerId: m.winner_id,
    inviteExpiresAt: ts(m.invite_expires_at) ?? 0,
    createdAt: ts(m.created_at) ?? 0,
    startedAt: ts(m.started_at),
    endedAt: ts(m.ended_at),
    updatedAt: ts(m.updated_at) ?? 0,
  };
}

export function toRoundView(
  r: MatchRoundRow,
  results: readonly RoundResultRow[],
  meId: string,
  partnerId: string,
): RoundView {
  const mine = results.find((x) => x.round_id === r.id && x.user_id === meId);
  const theirs = results.find((x) => x.round_id === r.id && x.user_id === partnerId);
  return {
    id: r.id,
    number: r.round_number,
    difficulty: r.difficulty,
    status: r.status,
    startsAt: ts(r.starts_at) ?? 0,
    deadlineAt: ts(r.deadline_at) ?? 0,
    firstFinishedAt: ts(r.first_finished_at),
    winnerId: r.winner_id,
    resolvedAt: ts(r.resolved_at),
    me: mine ? toResultView(mine) : null,
    partner: theirs ? toResultView(theirs) : null,
  };
}

/** The partner's user id from the match's point of view. */
export function partnerIdOf(m: Pick<MatchView, 'createdBy' | 'opponentId' | 'isCreator'>): string {
  return m.isCreator ? m.opponentId : m.createdBy;
}
