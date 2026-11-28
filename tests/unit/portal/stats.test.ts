import { describe, expect, it } from 'vitest';
import { computeStats, currentStreak, matchLabel, viewMatch, winsPerWeek, type MatchLite, type RoundLite } from '@/components/portal/lib/stats';

const ME = 'me';
const THEM = 'them';
const NOW = Date.parse('2026-11-29T12:00:00Z'); // a Sunday

function match(p: Partial<MatchLite> & { id: string }): MatchLite {
  return {
    createdBy: ME,
    opponentId: THEM,
    status: 'completed',
    gridSize: 6,
    difficulty: 'easy',
    totalRounds: 3,
    scoreCreator: 0,
    scoreOpponent: 0,
    winnerId: null,
    createdAt: '2026-11-28T10:00:00Z',
    endedAt: '2026-11-28T10:10:00Z',
    roundsPlayed: 3,
    creatorRoundsWon: 0,
    opponentRoundsWon: 0,
    creatorBestMs: null,
    opponentBestMs: null,
    ...p,
  };
}

describe('viewMatch', () => {
  it('flips perspective when I am the opponent', () => {
    const m = match({ id: 'a', createdBy: THEM, opponentId: ME, scoreCreator: 3, scoreOpponent: 5, creatorRoundsWon: 1, opponentRoundsWon: 2, winnerId: ME });
    const v = viewMatch(m, ME);
    expect(v).toMatchObject({ myScore: 5, theirScore: 3, myRounds: 2, theirRounds: 1, outcome: 'win', opponentId: THEM });
  });
  it('marks ties and abandoned races', () => {
    expect(viewMatch(match({ id: 't' }), ME).outcome).toBe('tie');
    const ab = viewMatch(match({ id: 'x', status: 'abandoned' }), ME);
    expect(ab.outcome).toBe('unfinished');
    expect(ab.label).toBe('left mid-race');
  });
});

describe('matchLabel', () => {
  it('is kind and specific', () => {
    expect(matchLabel({ outcome: 'win', myRounds: 3, theirRounds: 0, roundsPlayed: 3, status: 'completed' })).toBe('clean sweep ✨');
    expect(matchLabel({ outcome: 'win', myRounds: 2, theirRounds: 1, roundsPlayed: 3, status: 'completed' })).toBe('a photo finish');
    expect(matchLabel({ outcome: 'loss', myRounds: 1, theirRounds: 2, roundsPlayed: 3, status: 'completed' })).toBe('so, so close');
    expect(matchLabel({ outcome: 'tie', myRounds: 1, theirRounds: 1, roundsPlayed: 2, status: 'completed' })).toBe('tie. perfectly matched.');
  });
});

describe('currentStreak', () => {
  it('counts consecutive wins by the same person, skipping unfinished', () => {
    expect(currentStreak([{ outcome: 'win' }, { outcome: 'unfinished' }, { outcome: 'win' }, { outcome: 'loss' }])).toEqual({ who: 'me', count: 2 });
    expect(currentStreak([{ outcome: 'loss' }, { outcome: 'loss' }, { outcome: 'loss' }])).toEqual({ who: 'them', count: 3 });
    expect(currentStreak([{ outcome: 'tie' }, { outcome: 'win' }])).toEqual({ who: null, count: 0 });
    expect(currentStreak([])).toEqual({ who: null, count: 0 });
  });
});

describe('winsPerWeek', () => {
  it('buckets wins into Monday-based weeks, oldest first', () => {
    const ms = [
      match({ id: '1', winnerId: ME, endedAt: '2026-11-28T10:00:00Z' }), // this week (Mon 23 Nov)
      match({ id: '2', winnerId: THEM, endedAt: '2026-11-24T10:00:00Z' }), // this week
      match({ id: '3', winnerId: ME, endedAt: '2026-11-17T10:00:00Z' }), // last week
      match({ id: '4', winnerId: ME, endedAt: '2025-01-01T10:00:00Z' }), // too old
    ];
    const w = winsPerWeek(ms, ME, 8, NOW);
    expect(w).toHaveLength(8);
    expect(w[7]).toMatchObject({ weekStart: '2026-11-23', me: 1, them: 1 });
    expect(w[6]).toMatchObject({ weekStart: '2026-11-16', me: 1, them: 0 });
    expect(w.slice(0, 6).every((b) => b.me === 0 && b.them === 0)).toBe(true);
  });
});

describe('computeStats', () => {
  it('totals wins, solve times, fastest round and buckets', () => {
    const matches = [match({ id: 'a', winnerId: ME }), match({ id: 'b', winnerId: THEM }), match({ id: 'c' }), match({ id: 'd', status: 'abandoned' })];
    const rounds: RoundLite[] = [
      {
        id: 'r1',
        matchId: 'a',
        roundNumber: 1,
        difficulty: 'easy',
        gridSize: 6,
        winnerId: ME,
        status: 'resolved',
        results: [
          { userId: ME, status: 'finished', timeMs: 20_000, hintsUsed: 0 },
          { userId: THEM, status: 'finished', timeMs: 30_000, hintsUsed: 1 },
        ],
      },
      {
        id: 'r2',
        matchId: 'b',
        roundNumber: 1,
        difficulty: 'hard',
        gridSize: 7,
        winnerId: THEM,
        status: 'resolved',
        results: [
          { userId: ME, status: 'gave_up', timeMs: null, hintsUsed: 0 },
          { userId: THEM, status: 'finished', timeMs: 15_000, hintsUsed: 0 },
        ],
      },
      { id: 'r3', matchId: 'd', roundNumber: 1, difficulty: 'easy', gridSize: 6, winnerId: null, status: 'live', results: [] },
    ];
    const s = computeStats(matches, rounds, ME, NOW);
    expect(s).toMatchObject({ played: 3, myWins: 1, theirWins: 1, ties: 1, myAvgMs: 20_000, theirAvgMs: 22_500, roundsWon: { me: 1, them: 1 } });
    expect(s.fastest).toEqual({ who: 'them', ms: 15_000 });
    expect(s.byBucket.map((b) => b.key)).toEqual(['6·easy', '7·hard']);
    expect(s.byBucket[1]).toMatchObject({ myAvgMs: null, theirAvgMs: 15_000, rounds: 1 });
  });
  it('is empty-safe', () => {
    const s = computeStats([], [], ME, NOW);
    expect(s).toMatchObject({ played: 0, myWins: 0, theirWins: 0, myAvgMs: null, fastest: null });
    expect(s.weekly).toHaveLength(8);
  });
});
