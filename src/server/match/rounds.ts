import 'server-only';
import type { StartRoundResult } from '@/lib/db/types';
import { adminDb } from '@/server/match/admin';
import { throwRpcError } from '@/server/auth/errors';
import { matchConfig } from './config';

/**
 * Start round `roundNumber` (service role). Idempotent: if both players' ready calls race, the
 * second call returns the round the first created.
 */
export async function startRound(matchId: string, roundNumber: number): Promise<StartRoundResult> {
  const { data, error } = await adminDb().rpc('start_round', {
    p_match_id: matchId,
    p_round_number: roundNumber,
    p_countdown_ms: matchConfig.countdownMs,
    p_time_cap_seconds: matchConfig.timeCapSeconds,
  });
  if (error) throwRpcError(error);
  return data as StartRoundResult;
}
