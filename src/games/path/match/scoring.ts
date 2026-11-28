/**
 * Scoring + result mapping (PLAN §10), pure and shared. The database (resolve_round) is the
 * authority; these mirror it for display, optimistic UI and tests.
 */
import type { ResultView, RoundView } from './types';

export interface ScoreInput {
  userId: string;
  status: ResultView['status'];
  timeMs: number | null;
}

/** Round scores: fastest finisher 1000, slower round(1000 × fastest / theirs), gave up / timeout 0. */
export function scoreRound(results: readonly ScoreInput[]): { scores: Record<string, number>; winnerId: string | null } {
  const finished = results.filter((r) => r.status === 'finished' && r.timeMs != null) as (ScoreInput & { timeMs: number })[];
  const fastest = finished.length ? Math.min(...finished.map((r) => r.timeMs)) : null;
  const scores: Record<string, number> = {};
  for (const r of results) {
    if (r.status === 'finished' && r.timeMs != null && fastest != null) {
      scores[r.userId] = r.timeMs <= fastest ? 1000 : Math.round((1000 * fastest) / r.timeMs);
    } else {
      scores[r.userId] = 0;
    }
  }
  const atFastest = fastest == null ? [] : finished.filter((r) => r.timeMs === fastest);
  return { scores, winnerId: atFastest.length === 1 ? atFastest[0].userId : null };
}

export type Side = 'me' | 'partner';
export type RoundOutcome = Side | 'tie' | 'none';

/** Who took a resolved round, from my point of view. 'tie' = equal times, 'none' = nobody finished. */
export function roundOutcome(round: Pick<RoundView, 'winnerId' | 'me' | 'partner'>, meId: string): RoundOutcome {
  if (round.winnerId) return round.winnerId === meId ? 'me' : 'partner';
  const a = round.me;
  const b = round.partner;
  if (a?.status === 'finished' && b?.status === 'finished' && a.timeMs != null && a.timeMs === b.timeMs) return 'tie';
  if (a?.status === 'finished' && b?.status !== 'finished') return 'me';
  if (b?.status === 'finished' && a?.status !== 'finished') return 'partner';
  return 'none';
}

export interface Totals {
  score: Record<Side, number>;
  roundsWon: Record<Side, number>;
  /** sum of times over rounds BOTH finished (the tie-break) */
  sharedMs: Record<Side, number>;
  /** fastest finished round per player */
  bestMs: Record<Side, number | null>;
  bestRound: Record<Side, number | null>;
  played: number;
}

export function matchTotals(rounds: readonly RoundView[], meId: string): Totals {
  const t: Totals = {
    score: { me: 0, partner: 0 },
    roundsWon: { me: 0, partner: 0 },
    sharedMs: { me: 0, partner: 0 },
    bestMs: { me: null, partner: null },
    bestRound: { me: null, partner: null },
    played: 0,
  };
  for (const r of rounds) {
    if (r.status !== 'resolved') continue;
    t.played++;
    t.score.me += r.me?.score ?? 0;
    t.score.partner += r.partner?.score ?? 0;
    const o = roundOutcome(r, meId);
    if (o === 'me' || o === 'partner') {
      // only count a real winner (db winner_id) for rounds won; a lone finisher is the winner too
      t.roundsWon[o]++;
    }
    const mt = r.me?.status === 'finished' ? r.me.timeMs : null;
    const pt = r.partner?.status === 'finished' ? r.partner.timeMs : null;
    if (mt != null && pt != null) {
      t.sharedMs.me += mt;
      t.sharedMs.partner += pt;
    }
    if (mt != null && (t.bestMs.me == null || mt < t.bestMs.me)) {
      t.bestMs.me = mt;
      t.bestRound.me = r.number;
    }
    if (pt != null && (t.bestMs.partner == null || pt < t.bestMs.partner)) {
      t.bestMs.partner = pt;
      t.bestRound.partner = r.number;
    }
  }
  return t;
}

/** Match winner with the PLAN §10 tie-breaks: score → rounds won → lower shared time → tie. */
export function matchOutcome(t: Totals): Side | 'tie' {
  if (t.score.me !== t.score.partner) return t.score.me > t.score.partner ? 'me' : 'partner';
  if (t.roundsWon.me !== t.roundsWon.partner) return t.roundsWon.me > t.roundsWon.partner ? 'me' : 'partner';
  if (t.sharedMs.me !== t.sharedMs.partner) return t.sharedMs.me < t.sharedMs.partner ? 'me' : 'partner';
  return 'tie';
}

/** Server winner id → side (null winner on a completed match = tie). */
export function winnerSide(winnerId: string | null, meId: string): Side | 'tie' {
  if (!winnerId) return 'tie';
  return winnerId === meId ? 'me' : 'partner';
}

/** Flawless = finished without a single step back and no hints. */
export function isFlawless(r: ResultView | null | undefined): boolean {
  return !!r && r.status === 'finished' && r.backtracks === 0 && r.hintsUsed === 0;
}

export function resultLabel(r: ResultView | null | undefined): string {
  if (!r) return '—';
  switch (r.status) {
    case 'finished':
      return 'finished';
    case 'gave_up':
      return 'let this one go';
    case 'timeout':
      return 'ran out of time';
    default:
      return 'still going';
  }
}

/** Heading for the round result card. */
export function roundHeadline(outcome: RoundOutcome, n: number, partnerName: string): string {
  switch (outcome) {
    case 'me':
      return `round ${n} goes to you ✦`;
    case 'partner':
      return `round ${n} goes to ${partnerName}`;
    case 'tie':
      return `round ${n}: a perfect tie`;
    default:
      return `round ${n}: nobody took this one`;
  }
}

/** The kind line under a round result (never rubs it in). */
export function kindLine(outcome: RoundOutcome, partnerName: string, seed = 0): string {
  const pick = (xs: string[]) => xs[Math.abs(seed) % xs.length];
  switch (outcome) {
    case 'me':
      return pick([`${partnerName} was right behind you.`, 'nicely threaded.', `tell ${partnerName} it was close.`]);
    case 'partner':
      return pick(['so close. next one’s yours?', 'good line, just a little longer.', 'warming up, clearly.']);
    case 'tie':
      return 'same time, to the tenth. spooky.';
    default:
      return 'a tricky one. on to the next.';
  }
}

export function finalHeadline(outcome: Side | 'tie', partnerName: string): string {
  if (outcome === 'tie') return 'perfectly matched ♡';
  return outcome === 'me' ? 'you take the race ✦' : `${partnerName} takes the race`;
}
