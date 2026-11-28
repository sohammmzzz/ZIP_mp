/**
 * The race's client state machine (PLAN §2.7).
 *
 *  invited ──accept──▶ lobby ──both ready──▶ countdown ──starts_at──▶ playing
 *     │                                                      │ I finish / give up
 *  closed (declined · expired · cancelled · abandoned)       ▼
 *                                         waiting (partner still solving)
 *                                                      │ round resolves
 *                                                      ▼
 *                        round_result ──both ready (or auto after 8s)──▶ countdown ─▶ …
 *                                                      │ last round
 *                                                      ▼
 *                                                    final
 *
 * The server is the source of truth: the phase is DERIVED from the snapshot (plus the server
 * clock), and the snapshot changes only through `reduceMatch` events (full snapshot fetches,
 * Postgres Changes rows, optimistic results from our own API calls). Both functions are pure.
 */
import type { MatchRoundRow, MatchRow, RoundResultRow } from '@/lib/db/types';
import { toMatchView, toResultView, ts } from './mappers';
import type { CurrentPuzzle, MatchSnapshot, MatchStatus, ResultView, RoundView } from './types';

export type Phase =
  | 'loading'
  | 'invited'
  | 'lobby'
  | 'countdown'
  | 'playing'
  | 'waiting'
  | 'round_result'
  | 'final'
  | 'closed';

export interface PhaseInfo {
  phase: Phase;
  /** current round (countdown/playing/waiting/round_result) */
  round: RoundView | null;
  /** invited: who am I in the invite */
  role: 'inviter' | 'invitee' | null;
  /** closed: why */
  closedReason: Extract<MatchStatus, 'declined' | 'expired' | 'cancelled' | 'abandoned'> | null;
  /** partner already finished this round (shows banner + Give up) */
  partnerFinished: boolean;
  /** Give up allowed: partner finished, or deadline passed */
  canGiveUp: boolean;
  /** deadline passed while I'm still solving (waiting for the server to time the round out) */
  timeUp: boolean;
  isLastRound: boolean;
  /** puzzle for the current round is loaded */
  hasPuzzle: boolean;
}

const CLOSED = new Set<MatchStatus>(['declined', 'expired', 'cancelled', 'abandoned']);

export function currentRound(s: MatchSnapshot): RoundView | null {
  return s.rounds.find((r) => r.number === s.match.currentRound) ?? null;
}

export function derivePhase(s: MatchSnapshot | null, now: number): PhaseInfo {
  const base: PhaseInfo = {
    phase: 'loading',
    round: null,
    role: null,
    closedReason: null,
    partnerFinished: false,
    canGiveUp: false,
    timeUp: false,
    isLastRound: false,
    hasPuzzle: false,
  };
  if (!s) return base;
  const m = s.match;

  if (CLOSED.has(m.status)) return { ...base, phase: 'closed', closedReason: m.status as PhaseInfo['closedReason'] };
  if (m.status === 'invited') {
    if (m.inviteExpiresAt && m.inviteExpiresAt <= now) return { ...base, phase: 'closed', closedReason: 'expired' };
    return { ...base, phase: 'invited', role: m.isCreator ? 'inviter' : 'invitee' };
  }
  if (m.status === 'completed') return { ...base, phase: 'final', round: currentRound(s), isLastRound: true };
  if (m.status === 'lobby') return { ...base, phase: 'lobby' };

  // active
  const r = currentRound(s);
  if (!r) return { ...base, phase: 'lobby' };
  const info: PhaseInfo = {
    ...base,
    round: r,
    isLastRound: r.number >= m.totalRounds,
    hasPuzzle: s.current?.roundId === r.id,
    partnerFinished: r.partner?.status === 'finished',
  };
  if (r.status === 'resolved') return { ...info, phase: 'round_result' };
  if (now < r.startsAt) return { ...info, phase: 'countdown' };

  const mine = r.me?.status ?? 'solving';
  if (mine !== 'solving') return { ...info, phase: 'waiting' };
  const timeUp = now > r.deadlineAt;
  return {
    ...info,
    phase: 'playing',
    timeUp,
    canGiveUp: info.partnerFinished || r.firstFinishedAt != null || timeUp,
  };
}

/* ───────────────────────────── events ───────────────────────────── */

export type MatchEvent =
  | { type: 'snapshot'; snapshot: MatchSnapshot }
  | { type: 'match_row'; row: MatchRow }
  | { type: 'round_row'; row: MatchRoundRow }
  | { type: 'result_row'; row: RoundResultRow }
  /** optimistic: our own finish / give-up / hint response */
  | { type: 'my_result'; roundId: string; patch: Partial<ResultView> }
  /** broadcast "ready" from the partner (the db row follows) */
  | { type: 'partner_ready'; round: number }
  /** our own ready call succeeded */
  | { type: 'my_ready'; round: number }
  | { type: 'puzzle'; current: CurrentPuzzle };

function blankResult(userId: string): ResultView {
  return { userId, status: 'solving', timeMs: null, rawTimeMs: null, backtracks: 0, hintsUsed: 0, score: 0 };
}

function patchRound(s: MatchSnapshot, roundId: string, f: (r: RoundView) => RoundView): MatchSnapshot {
  let hit = false;
  const rounds = s.rounds.map((r) => {
    if (r.id !== roundId) return r;
    hit = true;
    return f(r);
  });
  return hit ? { ...s, rounds } : s;
}

/** Apply one event. Returns the same object when nothing changed. */
export function reduceMatch(s: MatchSnapshot | null, ev: MatchEvent): MatchSnapshot | null {
  if (ev.type === 'snapshot') {
    const next = ev.snapshot;
    // keep a puzzle we fetched separately if this (possibly older) snapshot doesn't carry it
    if (s?.current && !next.current) {
      const cur = next.rounds.find((r) => r.number === next.match.currentRound);
      if (cur && cur.id === s.current.roundId) return { ...next, current: s.current };
    }
    return next;
  }
  if (!s) return s;

  switch (ev.type) {
    case 'match_row': {
      if (ev.row.id !== s.match.id) return s;
      const updated = ts(ev.row.updated_at) ?? 0;
      if (updated && s.match.updatedAt && updated < s.match.updatedAt) return s; // stale
      return { ...s, match: toMatchView(ev.row, s.me.id) };
    }
    case 'round_row': {
      const row = ev.row;
      if (row.match_id !== s.match.id) return s;
      const known = s.rounds.find((r) => r.id === row.id);
      const view: RoundView = {
        id: row.id,
        number: row.round_number,
        difficulty: row.difficulty,
        status: row.status,
        startsAt: ts(row.starts_at) ?? 0,
        deadlineAt: ts(row.deadline_at) ?? 0,
        firstFinishedAt: ts(row.first_finished_at),
        winnerId: row.winner_id,
        resolvedAt: ts(row.resolved_at),
        me: known?.me ?? blankResult(s.me.id),
        partner: known?.partner ?? blankResult(s.partner.id),
      };
      const rounds = known
        ? s.rounds.map((r) => (r.id === row.id ? view : r))
        : [...s.rounds, view].sort((a, b) => a.number - b.number);
      // a new round implies the match moved on (the match row usually arrives too)
      const match =
        !known && view.number > s.match.currentRound
          ? { ...s.match, status: 'active' as const, currentRound: view.number, ready: { me: false, partner: false } }
          : s.match;
      return { ...s, rounds, match };
    }
    case 'result_row': {
      const row = ev.row;
      const side = row.user_id === s.me.id ? 'me' : row.user_id === s.partner.id ? 'partner' : null;
      if (!side) return s;
      return patchRound(s, row.round_id, (r) => ({ ...r, [side]: toResultView(row) }));
    }
    case 'my_result':
      return patchRound(s, ev.roundId, (r) => ({ ...r, me: { ...(r.me ?? blankResult(s.me.id)), ...ev.patch } }));
    case 'partner_ready':
      if (ev.round !== s.match.currentRound || s.match.ready.partner) return s;
      return { ...s, match: { ...s.match, ready: { ...s.match.ready, partner: true } } };
    case 'my_ready':
      if (ev.round !== s.match.currentRound || s.match.ready.me) return s;
      return { ...s, match: { ...s.match, ready: { ...s.match.ready, me: true } } };
    case 'puzzle':
      return { ...s, current: ev.current };
    default:
      return s;
  }
}

/** True when a result row belongs to a round we don't know yet (→ refetch the snapshot). */
export function isUnknownRound(s: MatchSnapshot | null, roundId: string): boolean {
  return !!s && !s.rounds.some((r) => r.id === roundId);
}

/** The next moment the derived phase can change on its own (countdown end, deadline). */
export function nextBoundary(s: MatchSnapshot | null, now: number): number | null {
  if (!s) return null;
  const r = currentRound(s);
  const candidates: number[] = [];
  if (s.match.status === 'invited' && s.match.inviteExpiresAt > now) candidates.push(s.match.inviteExpiresAt);
  if (r && r.status !== 'resolved') {
    if (r.startsAt > now) candidates.push(r.startsAt);
    if (r.deadlineAt > now) candidates.push(r.deadlineAt + 250);
  }
  return candidates.length ? Math.min(...candidates) : null;
}
