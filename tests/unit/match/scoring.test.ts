import { describe, expect, it } from 'vitest';
import {
  finalHeadline,
  isFlawless,
  kindLine,
  matchOutcome,
  matchTotals,
  roundHeadline,
  roundOutcome,
  scoreRound,
  winnerSide,
} from '@/games/path/match/scoring';
import { settingsLine, shortTime, preciseTime, validateRounds } from '@/games/path/match/format';
import { toMatchView, toResultView, toRoundView } from '@/games/path/match/mappers';
import { ME, PARTNER, matchRow, result, resultRow, roundRow, roundView } from './fixtures';

describe('scoreRound (PLAN §10)', () => {
  it('fastest gets 1000, slower gets round(1000 × fastest / theirs)', () => {
    const r = scoreRound([
      { userId: 'a', status: 'finished', timeMs: 41_000 },
      { userId: 'b', status: 'finished', timeMs: 58_000 },
    ]);
    expect(r.scores).toEqual({ a: 1000, b: Math.round((1000 * 41_000) / 58_000) });
    expect(r.scores.b).toBe(707);
    expect(r.winnerId).toBe('a');
  });

  it('give-up / timeout scores 0 and the lone finisher wins', () => {
    const r = scoreRound([
      { userId: 'a', status: 'gave_up', timeMs: null },
      { userId: 'b', status: 'finished', timeMs: 90_000 },
    ]);
    expect(r.scores).toEqual({ a: 0, b: 1000 });
    expect(r.winnerId).toBe('b');
  });

  it('both out → 0–0, no winner', () => {
    const r = scoreRound([
      { userId: 'a', status: 'timeout', timeMs: null },
      { userId: 'b', status: 'gave_up', timeMs: null },
    ]);
    expect(r.scores).toEqual({ a: 0, b: 0 });
    expect(r.winnerId).toBeNull();
  });

  it('exact tie → both 1000, no winner', () => {
    const r = scoreRound([
      { userId: 'a', status: 'finished', timeMs: 30_000 },
      { userId: 'b', status: 'finished', timeMs: 30_000 },
    ]);
    expect(r.scores).toEqual({ a: 1000, b: 1000 });
    expect(r.winnerId).toBeNull();
  });
});

describe('roundOutcome', () => {
  it('uses the server winner id', () => {
    expect(roundOutcome(roundView(1, result(ME), result(PARTNER), { winnerId: ME }), ME)).toBe('me');
    expect(roundOutcome(roundView(1, result(ME), result(PARTNER), { winnerId: PARTNER }), ME)).toBe('partner');
  });
  it('tie when both finished with equal times and no winner', () => {
    expect(roundOutcome(roundView(1, result(ME, { timeMs: 5 }), result(PARTNER, { timeMs: 5 })), ME)).toBe('tie');
  });
  it('none when nobody finished', () => {
    expect(roundOutcome(roundView(1, result(ME, { status: 'gave_up', timeMs: null }), result(PARTNER, { status: 'timeout', timeMs: null })), ME)).toBe(
      'none',
    );
  });
  it('falls back to the lone finisher before the winner id arrives', () => {
    expect(roundOutcome(roundView(1, result(ME), result(PARTNER, { status: 'gave_up', timeMs: null })), ME)).toBe('me');
  });
});

describe('matchTotals + matchOutcome tie-breaks', () => {
  const rounds = [
    roundView(1, result(ME, { timeMs: 40_000, score: 1000 }), result(PARTNER, { timeMs: 80_000, score: 500 }), { winnerId: ME }),
    roundView(2, result(ME, { timeMs: 60_000, score: 500 }), result(PARTNER, { timeMs: 30_000, score: 1000 }), { winnerId: PARTNER }),
  ];
  it('sums scores, rounds won, shared time and fastest rounds', () => {
    const t = matchTotals(rounds, ME);
    expect(t.score).toEqual({ me: 1500, partner: 1500 });
    expect(t.roundsWon).toEqual({ me: 1, partner: 1 });
    expect(t.sharedMs).toEqual({ me: 100_000, partner: 110_000 });
    expect(t.bestMs).toEqual({ me: 40_000, partner: 30_000 });
    expect(t.bestRound).toEqual({ me: 1, partner: 2 });
    expect(t.played).toBe(2);
  });
  it('equal score and rounds → lower total time over rounds both finished wins', () => {
    expect(matchOutcome(matchTotals(rounds, ME))).toBe('me');
  });
  it('score beats rounds won', () => {
    const t = matchTotals(rounds, ME);
    expect(matchOutcome({ ...t, score: { me: 1400, partner: 1500 } })).toBe('partner');
  });
  it('rounds won breaks a score tie', () => {
    const t = matchTotals(rounds, ME);
    expect(matchOutcome({ ...t, roundsWon: { me: 0, partner: 1 } })).toBe('partner');
  });
  it('everything equal → tie', () => {
    const t = matchTotals(rounds, ME);
    expect(matchOutcome({ ...t, sharedMs: { me: 1, partner: 1 } })).toBe('tie');
  });
  it('skips unresolved rounds', () => {
    const t = matchTotals([...rounds, roundView(3, result(ME, { score: 999 }), null, { status: 'live' })], ME);
    expect(t.score.me).toBe(1500);
    expect(t.played).toBe(2);
  });
  it('winnerSide maps the server winner (null = tie)', () => {
    expect(winnerSide(ME, ME)).toBe('me');
    expect(winnerSide(PARTNER, ME)).toBe('partner');
    expect(winnerSide(null, ME)).toBe('tie');
  });
});

describe('copy helpers', () => {
  it('headlines and kind lines', () => {
    expect(roundHeadline('me', 2, 'Arya')).toBe('round 2 goes to you ✦');
    expect(roundHeadline('partner', 2, 'Arya')).toBe('round 2 goes to Arya');
    expect(finalHeadline('tie', 'Arya')).toBe('perfectly matched ♡');
    expect(kindLine('partner', 'Arya', 0)).toMatch(/\S/);
  });
  it('flawless = finished, no backtracks, no hints', () => {
    expect(isFlawless(result(ME))).toBe(true);
    expect(isFlawless(result(ME, { backtracks: 1 }))).toBe(false);
    expect(isFlawless(result(ME, { hintsUsed: 1 }))).toBe(false);
    expect(isFlawless(result(ME, { status: 'gave_up' }))).toBe(false);
  });
});

describe('format', () => {
  it('times', () => {
    expect(shortTime(42_100)).toBe('0:42');
    expect(shortTime(61_000)).toBe('1:01');
    expect(shortTime(null)).toBe('—');
    expect(preciseTime(42_130)).toBe('0:42.1');
  });
  it('settings line', () => {
    expect(settingsLine({ gridSize: 6, difficulty: 'medium', totalRounds: 5 })).toBe('6×6 · medium · best of 5');
  });
  it('rounds validation: presets 2..99, custom 3..99', () => {
    expect(validateRounds(2, false)).toBeNull();
    expect(validateRounds(2, true)).not.toBeNull();
    expect(validateRounds(3, true)).toBeNull();
    expect(validateRounds(99, true)).toBeNull();
    expect(validateRounds(100, true)).not.toBeNull();
    expect(validateRounds(4.5, true)).not.toBeNull();
  });
});

describe('row mappers', () => {
  it('maps a match from either side', () => {
    const row = matchRow({ ready: [PARTNER], score_creator: 10, score_opponent: 20 });
    const mine = toMatchView(row, ME);
    expect(mine.isCreator).toBe(true);
    expect(mine.ready).toEqual({ me: false, partner: true });
    expect(mine.score).toEqual({ me: 10, partner: 20 });
    const theirs = toMatchView(row, PARTNER);
    expect(theirs.isCreator).toBe(false);
    expect(theirs.ready).toEqual({ me: true, partner: false });
    expect(theirs.score).toEqual({ me: 20, partner: 10 });
  });
  it('maps rounds with own + partner results', () => {
    const r = roundRow(1);
    const v = toRoundView(r, [resultRow(r.id, ME, { status: 'finished', time_ms: 1234, score: 1000 }), resultRow(r.id, PARTNER)], ME, PARTNER);
    expect(v.me?.timeMs).toBe(1234);
    expect(v.partner?.status).toBe('solving');
    expect(v.startsAt).toBe(Date.parse(r.starts_at));
    expect(toResultView(resultRow(r.id, ME)).score).toBe(0);
  });
});
