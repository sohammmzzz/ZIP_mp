import 'server-only';
import type { MatchSummaryRow } from '@/lib/db/types';
import type { PlayerContext } from '@/server/auth/requireUser';
import type { MatchLite, RoundLite } from '../lib/stats';

type Sb = PlayerContext['supabase'];

const SUMMARY_COLS =
  'id, partnership_id, created_by, opponent_id, status, grid_size, difficulty, total_rounds, score_creator, score_opponent, winner_id, created_at, ended_at, rounds_played, creator_rounds_won, opponent_rounds_won, creator_best_ms, opponent_best_ms';

export const HISTORY_STATUSES = ['completed', 'abandoned'];

function toLite(r: MatchSummaryRow): MatchLite {
  return {
    id: r.id,
    createdBy: r.created_by,
    opponentId: r.opponent_id,
    status: r.status,
    gridSize: r.grid_size,
    difficulty: r.difficulty,
    totalRounds: r.total_rounds,
    scoreCreator: r.score_creator,
    scoreOpponent: r.score_opponent,
    winnerId: r.winner_id,
    createdAt: r.created_at,
    endedAt: r.ended_at,
    roundsPlayed: Number(r.rounds_played ?? 0),
    creatorRoundsWon: Number(r.creator_rounds_won ?? 0),
    opponentRoundsWon: Number(r.opponent_rounds_won ?? 0),
    creatorBestMs: r.creator_best_ms == null ? null : Number(r.creator_best_ms),
    opponentBestMs: r.opponent_best_ms == null ? null : Number(r.opponent_best_ms),
  };
}

async function inChunks<T>(ids: string[], size: number, fn: (chunk: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += size) out.push(...(await fn(ids.slice(i, i + size))));
  return out;
}

export interface PersonName {
  id: string;
  displayName: string;
  emoji: string;
}

async function loadPeople(sb: Sb, ids: string[]): Promise<Record<string, PersonName>> {
  const uniq = [...new Set(ids)];
  if (!uniq.length) return {};
  const { data } = await sb.from('profiles').select('id, display_name, emoji').in('id', uniq);
  const out: Record<string, PersonName> = {};
  for (const r of (data ?? []) as Array<{ id: string; display_name: string; emoji: string }>) out[r.id] = { id: r.id, displayName: r.display_name, emoji: r.emoji };
  return out;
}

async function loadRounds(sb: Sb, matches: MatchLite[]): Promise<RoundLite[]> {
  const ids = matches.map((m) => m.id);
  if (!ids.length) return [];
  const size = new Map(matches.map((m) => [m.id, m.gridSize]));
  const rounds = await inChunks(ids, 100, async (chunk) => {
    const { data, error } = await sb
      .from('match_rounds')
      .select('id, match_id, round_number, difficulty, winner_id, status')
      .in('match_id', chunk)
      .order('round_number', { ascending: true });
    if (error) throw new Error(`match_rounds: ${error.message}`);
    return (data ?? []) as Array<{ id: string; match_id: string; round_number: number; difficulty: string; winner_id: string | null; status: string }>;
  });
  const results = await inChunks(
    rounds.map((r) => r.id),
    120,
    async (chunk) => {
      const { data, error } = await sb.from('round_results').select('round_id, user_id, status, time_ms, hints_used').in('round_id', chunk);
      if (error) throw new Error(`round_results: ${error.message}`);
      return (data ?? []) as Array<{ round_id: string; user_id: string; status: string; time_ms: number | null; hints_used: number }>;
    },
  );
  const byRound = new Map<string, RoundLite['results']>();
  for (const r of results) {
    const list = byRound.get(r.round_id) ?? [];
    list.push({ userId: r.user_id, status: r.status, timeMs: r.time_ms, hintsUsed: r.hints_used ?? 0 });
    byRound.set(r.round_id, list);
  }
  return rounds.map((r) => ({
    id: r.id,
    matchId: r.match_id,
    roundNumber: r.round_number,
    difficulty: r.difficulty,
    gridSize: size.get(r.match_id) ?? 6,
    winnerId: r.winner_id,
    status: r.status,
    results: byRound.get(r.id) ?? [],
  }));
}

export interface HistoryData {
  matches: MatchLite[];
  rounds: RoundLite[];
  people: Record<string, PersonName>;
}

/** Past races (newest first) from v_match_summary + their rounds for analytics. RLS scopes it to me. */
export async function loadHistory(ctx: PlayerContext, opts: { limit?: number } = {}): Promise<HistoryData> {
  const sb = ctx.supabase;
  const { data, error } = await sb
    .from('v_match_summary')
    .select(SUMMARY_COLS)
    .or(`created_by.eq.${ctx.user.id},opponent_id.eq.${ctx.user.id}`)
    .in('status', HISTORY_STATUSES)
    .order('created_at', { ascending: false })
    .limit(opts.limit ?? 200);
  if (error) throw new Error(`v_match_summary: ${error.message}`);
  const matches = ((data ?? []) as MatchSummaryRow[]).map(toLite);
  const [rounds, people] = await Promise.all([loadRounds(sb, matches), loadPeople(sb, matches.flatMap((m) => [m.createdBy, m.opponentId]))]);
  return { matches, rounds, people };
}

/** The most recent finished race (for the home snippet), or null. */
export async function loadLastMatch(ctx: PlayerContext): Promise<{ match: MatchLite; people: Record<string, PersonName> } | null> {
  const { data } = await ctx.supabase
    .from('v_match_summary')
    .select(SUMMARY_COLS)
    .or(`created_by.eq.${ctx.user.id},opponent_id.eq.${ctx.user.id}`)
    .in('status', HISTORY_STATUSES)
    .order('created_at', { ascending: false })
    .limit(1);
  const row = (data as MatchSummaryRow[] | null)?.[0];
  if (!row) return null;
  const match = toLite(row);
  return { match, people: await loadPeople(ctx.supabase, [match.createdBy, match.opponentId]) };
}

/** One match with every round and both results. null if missing / not mine. */
export async function loadMatchDetail(ctx: PlayerContext, matchId: string): Promise<{ match: MatchLite; rounds: RoundLite[]; people: Record<string, PersonName> } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(matchId)) return null;
  const { data, error } = await ctx.supabase.from('v_match_summary').select(SUMMARY_COLS).eq('id', matchId).maybeSingle<MatchSummaryRow>();
  if (error || !data) return null;
  const match = toLite(data);
  const [rounds, people] = await Promise.all([loadRounds(ctx.supabase, [match]), loadPeople(ctx.supabase, [match.createdBy, match.opponentId])]);
  return { match, rounds, people };
}
