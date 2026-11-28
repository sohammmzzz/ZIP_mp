/** History analytics (pure; unit-tested). Everything is from "my" perspective. */

export interface MatchLite {
  id: string;
  createdBy: string;
  opponentId: string;
  status: string;
  gridSize: number;
  difficulty: string;
  totalRounds: number;
  scoreCreator: number;
  scoreOpponent: number;
  winnerId: string | null;
  createdAt: string;
  endedAt: string | null;
  roundsPlayed: number;
  creatorRoundsWon: number;
  opponentRoundsWon: number;
  creatorBestMs: number | null;
  opponentBestMs: number | null;
}

export interface RoundResultLite {
  userId: string;
  status: string;
  timeMs: number | null;
  hintsUsed: number;
}

export interface RoundLite {
  id: string;
  matchId: string;
  roundNumber: number;
  difficulty: string;
  gridSize: number;
  winnerId: string | null;
  status: string;
  results: RoundResultLite[];
}

export type Outcome = 'win' | 'loss' | 'tie' | 'unfinished';

export interface MatchView {
  id: string;
  opponentId: string;
  myScore: number;
  theirScore: number;
  myRounds: number;
  theirRounds: number;
  outcome: Outcome;
  label: string;
  myBestMs: number | null;
  theirBestMs: number | null;
}

/** Turn a summary row into my point of view. */
export function viewMatch(m: MatchLite, me: string): MatchView {
  const iAmCreator = m.createdBy === me;
  const myScore = iAmCreator ? m.scoreCreator : m.scoreOpponent;
  const theirScore = iAmCreator ? m.scoreOpponent : m.scoreCreator;
  const myRounds = iAmCreator ? m.creatorRoundsWon : m.opponentRoundsWon;
  const theirRounds = iAmCreator ? m.opponentRoundsWon : m.creatorRoundsWon;
  let outcome: Outcome = 'unfinished';
  if (m.status === 'completed') outcome = m.winnerId == null ? 'tie' : m.winnerId === me ? 'win' : 'loss';
  return {
    id: m.id,
    opponentId: iAmCreator ? m.opponentId : m.createdBy,
    myScore,
    theirScore,
    myRounds,
    theirRounds,
    outcome,
    label: matchLabel({ outcome, myRounds, theirRounds, roundsPlayed: m.roundsPlayed, status: m.status }),
    myBestMs: iAmCreator ? m.creatorBestMs : m.opponentBestMs,
    theirBestMs: iAmCreator ? m.opponentBestMs : m.creatorBestMs,
  };
}

/** A short, kind caption for a match. */
export function matchLabel(x: { outcome: Outcome; myRounds: number; theirRounds: number; roundsPlayed: number; status: string }): string {
  if (x.status === 'abandoned') return 'left mid-race';
  if (x.outcome === 'unfinished') return 'still going';
  if (x.outcome === 'tie') return 'tie. perfectly matched.';
  const diff = Math.abs(x.myRounds - x.theirRounds);
  const sweep = x.roundsPlayed > 1 && (x.myRounds === 0 || x.theirRounds === 0);
  if (x.outcome === 'win') {
    if (sweep) return 'clean sweep ✨';
    if (diff <= 1) return 'a photo finish';
    return 'you took this one';
  }
  if (sweep) return 'their day entirely';
  if (diff <= 1) return 'so, so close';
  return 'they took this one';
}

export interface Streak {
  who: 'me' | 'them' | null;
  count: number;
}

/** Consecutive match wins by the same person, newest first (ties break the streak). */
export function currentStreak(views: Array<Pick<MatchView, 'outcome'>>): Streak {
  let who: 'me' | 'them' | null = null;
  let count = 0;
  for (const v of views) {
    if (v.outcome === 'unfinished') continue;
    const w = v.outcome === 'win' ? 'me' : v.outcome === 'loss' ? 'them' : null;
    if (w === null) break;
    if (who === null) who = w;
    if (w !== who) break;
    count++;
  }
  return { who: count ? who : null, count };
}

export interface WeekBucket {
  /** ISO date of the Monday starting the week (local). */
  weekStart: string;
  me: number;
  them: number;
}

function mondayOf(t: number): Date {
  const d = new Date(t);
  const day = (d.getDay() + 6) % 7; // Monday = 0
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - day);
}

function isoDate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Match wins per week for the last `weeks` weeks (oldest first). */
export function winsPerWeek(matches: MatchLite[], me: string, weeks = 8, now = Date.now()): WeekBucket[] {
  const start = mondayOf(now);
  const buckets: WeekBucket[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() - i * 7);
    buckets.push({ weekStart: isoDate(d), me: 0, them: 0 });
  }
  const index = new Map(buckets.map((b, i) => [b.weekStart, i]));
  for (const m of matches) {
    if (m.status !== 'completed' || !m.winnerId) continue;
    const key = isoDate(mondayOf(Date.parse(m.endedAt ?? m.createdAt)));
    const i = index.get(key);
    if (i == null) continue;
    if (m.winnerId === me) buckets[i].me++;
    else buckets[i].them++;
  }
  return buckets;
}

export interface BucketAvg {
  key: string;
  gridSize: number;
  difficulty: string;
  myAvgMs: number | null;
  theirAvgMs: number | null;
  rounds: number;
}

const DIFF_ORDER: Record<string, number> = { easy: 0, medium: 1, hard: 2 };

export interface HistoryStats {
  played: number;
  myWins: number;
  theirWins: number;
  ties: number;
  streak: Streak;
  myAvgMs: number | null;
  theirAvgMs: number | null;
  fastest: { who: 'me' | 'them'; ms: number } | null;
  roundsWon: { me: number; them: number };
  weekly: WeekBucket[];
  byBucket: BucketAvg[];
}

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

/**
 * Header stats for /history. `matches` should be newest first; only completed matches count
 * toward wins/streaks, but every finished round counts toward solve times.
 */
export function computeStats(matches: MatchLite[], rounds: RoundLite[], me: string, now = Date.now()): HistoryStats {
  const views = matches.map((m) => viewMatch(m, me));
  let myWins = 0;
  let theirWins = 0;
  let ties = 0;
  let played = 0;
  for (const v of views) {
    if (v.outcome === 'unfinished') continue;
    played++;
    if (v.outcome === 'win') myWins++;
    else if (v.outcome === 'loss') theirWins++;
    else ties++;
  }

  const mine: number[] = [];
  const theirs: number[] = [];
  let fastest: HistoryStats['fastest'] = null;
  const roundsWon = { me: 0, them: 0 };
  const buckets = new Map<string, { gridSize: number; difficulty: string; mine: number[]; theirs: number[]; rounds: number }>();

  for (const r of rounds) {
    if (r.status !== 'resolved') continue;
    if (r.winnerId) {
      if (r.winnerId === me) roundsWon.me++;
      else roundsWon.them++;
    }
    const key = `${r.gridSize}·${r.difficulty}`;
    let b = buckets.get(key);
    if (!b) {
      b = { gridSize: r.gridSize, difficulty: r.difficulty, mine: [], theirs: [], rounds: 0 };
      buckets.set(key, b);
    }
    b.rounds++;
    for (const res of r.results) {
      if (res.status !== 'finished' || res.timeMs == null) continue;
      const isMe = res.userId === me;
      (isMe ? mine : theirs).push(res.timeMs);
      (isMe ? b.mine : b.theirs).push(res.timeMs);
      if (!fastest || res.timeMs < fastest.ms) fastest = { who: isMe ? 'me' : 'them', ms: res.timeMs };
    }
  }

  const byBucket: BucketAvg[] = [...buckets.entries()]
    .map(([key, b]) => ({ key, gridSize: b.gridSize, difficulty: b.difficulty, myAvgMs: avg(b.mine), theirAvgMs: avg(b.theirs), rounds: b.rounds }))
    .sort((a, b) => a.gridSize - b.gridSize || (DIFF_ORDER[a.difficulty] ?? 9) - (DIFF_ORDER[b.difficulty] ?? 9));

  return {
    played,
    myWins,
    theirWins,
    ties,
    streak: currentStreak(views),
    myAvgMs: avg(mine),
    theirAvgMs: avg(theirs),
    fastest,
    roundsWon,
    weekly: winsPerWeek(matches, me, 8, now),
    byBucket,
  };
}
