import 'server-only';
import { PUBLIC_PROFILE_COLUMNS, toPublicProfile } from '@/lib/db/mappers';
import type { MatchRoundRow, MatchRow, ProfileRow, RoundResultRow } from '@/lib/db/types';
import { adminDb } from '@/server/match/admin';
import { ApiError } from '@/server/auth/errors';
import type { ServerSupabase } from '@/server/auth/session';
import { toMatchView, toRoundView } from '@/games/path/match/mappers';
import type { CurrentPuzzle, MatchSnapshot } from '@/games/path/match/types';
import { matchConfig } from './config';
import { loadLevel } from './levels';

type ProfileCols = Pick<ProfileRow, 'id' | 'username' | 'display_name' | 'emoji' | 'timezone'>;

async function readMatch(supabase: ServerSupabase, matchId: string): Promise<MatchRow> {
  const { data, error } = await supabase.from('matches').select('*').eq('id', matchId).maybeSingle<MatchRow>();
  if (error) throw error;
  if (!data) throw new ApiError(404, 'race not found', 'match_not_found');
  return data;
}

async function readRounds(supabase: ServerSupabase, matchId: string): Promise<MatchRoundRow[]> {
  const { data, error } = await supabase
    .from('match_rounds')
    .select('*')
    .eq('match_id', matchId)
    .order('round_number', { ascending: true });
  if (error) throw error;
  return (data ?? []) as MatchRoundRow[];
}

/**
 * Settle a round whose deadline passed while nobody was around to finish it (both players
 * closed the app, or the last one never submitted). resolve_round is idempotent.
 */
async function resolveIfOverdue(round: MatchRoundRow | undefined, now: number): Promise<boolean> {
  if (!round || round.status === 'resolved') return false;
  if (Date.parse(round.deadline_at) > now) return false;
  const { error } = await adminDb().rpc('resolve_round', { p_round_id: round.id });
  if (error) {
    console.error('[match] resolve_round (overdue) failed', error.message);
    return false;
  }
  return true;
}

/** Full state of a match for the signed-in member (RLS reads + service-role puzzle). */
export async function buildSnapshot(supabase: ServerSupabase, userId: string, matchId: string): Promise<MatchSnapshot> {
  let match = await readMatch(supabase, matchId);
  let rounds = await readRounds(supabase, matchId);

  if (match.status === 'active') {
    const current = rounds.find((r) => r.round_number === match.current_round);
    if (await resolveIfOverdue(current, Date.now())) {
      [match, rounds] = await Promise.all([readMatch(supabase, matchId), readRounds(supabase, matchId)]);
    }
  }

  const partnerId = match.created_by === userId ? match.opponent_id : match.created_by;
  const roundIds = rounds.map((r) => r.id);

  const [resultsRes, profilesRes] = await Promise.all([
    roundIds.length
      ? supabase.from('round_results').select('*').in('round_id', roundIds)
      : Promise.resolve({ data: [] as RoundResultRow[], error: null }),
    supabase.from('profiles').select(PUBLIC_PROFILE_COLUMNS).in('id', [userId, partnerId]),
  ]);
  if (resultsRes.error) throw resultsRes.error;
  if (profilesRes.error) throw profilesRes.error;
  const results = (resultsRes.data ?? []) as RoundResultRow[];
  const profiles = (profilesRes.data ?? []) as ProfileCols[];

  const fallback = (id: string): ProfileCols => ({ id, username: 'someone', display_name: 'your person', emoji: '🌙', timezone: 'UTC' });
  const me = toPublicProfile(profiles.find((p) => p.id === userId) ?? fallback(userId));
  const partner = toPublicProfile(profiles.find((p) => p.id === partnerId) ?? fallback(partnerId));

  // Invite lapsed but nobody touched it yet: show it as expired (respond/create write it lazily).
  const view = toMatchView(match, userId);
  const now = Date.now();
  if (view.status === 'invited' && view.inviteExpiresAt <= now) view.status = 'expired';

  const cur = rounds.find((r) => r.round_number === match.current_round);
  let current: CurrentPuzzle | null = null;
  if (cur && now >= Date.parse(cur.starts_at) - matchConfig.puzzleLeadMs) {
    const level = await loadLevel(cur.level_id, false);
    current = { roundId: cur.id, levelCode: level.code, puzzle: level.puzzle };
  }

  return {
    serverNow: Date.now(),
    me,
    partner,
    match: view,
    rounds: rounds.map((r) => toRoundView(r, results, userId, partnerId)),
    current,
    config: { hintPenaltySeconds: matchConfig.hintPenaltySeconds, timeCapSeconds: matchConfig.timeCapSeconds },
  };
}
