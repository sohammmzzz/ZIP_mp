import 'server-only';
import { getAdminDb } from '@/server/levels/admin-store';

/** Personal bests per "size-difficulty" from solo_runs (levels aren't player-readable, so service role). */
export async function loadSoloBests(userId: string): Promise<Record<string, number>> {
  try {
    const db = getAdminDb();
    const { data, error } = await db
      .from('solo_runs')
      .select('time_ms, level:levels(size, difficulty)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(2000);
    if (error) throw new Error(error.message);
    const out: Record<string, number> = {};
    for (const r of (data ?? []) as unknown as Array<{ time_ms: number; level: { size: number; difficulty: string } | null }>) {
      if (!r.level) continue;
      const k = `${r.level.size}-${r.level.difficulty}`;
      if (out[k] == null || r.time_ms < out[k]) out[k] = r.time_ms;
    }
    return out;
  } catch (e) {
    console.error('[portal] loadSoloBests', e);
    return {};
  }
}

/** Number of solo puzzles solved (for small stats). */
export async function countSoloRuns(userId: string): Promise<number> {
  try {
    const { count } = await getAdminDb().from('solo_runs').select('id', { count: 'exact', head: true }).eq('user_id', userId);
    return count ?? 0;
  } catch {
    return 0;
  }
}
