import 'server-only';
import type { Difficulty, Puzzle, LevelMetrics } from '@/games/path/engine/types';
import type { Db } from '@/server/levels/store';
import { loadSchedulerConfig, type ProviderState, type SchedulerConfig } from '@/server/scheduler/config';
import { jobKey, nextRunAt, candidateRunDates, type SlotLike } from '@/server/scheduler/slots';
import type { JobRunRow } from '@/server/scheduler/tick';

export const SIZES = [6, 7] as const;
export const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];

export interface SlotRow extends SlotLike {
  difficulty: Difficulty;
  size: number;
  count: number;
  enabled: boolean;
}

function check<T>(r: { data: T | null; error: { message: string } | null }, what: string): T {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data as T;
}

export async function levelCounts(db: Db) {
  const combos = SIZES.flatMap((size) => DIFFICULTIES.flatMap((difficulty) => (['active', 'retired'] as const).map((status) => ({ size, difficulty, status }))));
  const counts = await Promise.all(
    combos.map(async (c) => {
      const { count, error } = await db.from('levels').select('id', { count: 'exact', head: true }).eq('size', c.size).eq('difficulty', c.difficulty).eq('status', c.status);
      if (error) throw new Error(error.message);
      return { ...c, count: count ?? 0 };
    }),
  );
  return counts;
}

const startOfUtcDay = (d: Date) => `${d.toISOString().slice(0, 10)}T00:00:00Z`;

export async function loadSlots(db: Db): Promise<SlotRow[]> {
  return check(await db.from('generation_slots').select('*').order('local_time'), 'slots') as SlotRow[];
}

export async function nextSlots(db: Db, slots: SlotRow[], now = new Date(), limit = 5) {
  const enabled = slots.filter((s) => s.enabled);
  if (!enabled.length) return [];
  const dates = candidateRunDates(enabled, now);
  const existing = check(
    await db.from('job_runs').select('slot_id, run_date').in('slot_id', enabled.map((s) => s.id)).in('run_date', dates),
    'job_runs',
  ) as Array<{ slot_id: string; run_date: string }>;
  const keys = new Set(existing.map((r) => jobKey(r.slot_id, r.run_date)));
  return enabled
    .map((s) => ({ slot: s, ...nextRunAt(s, now, keys) }))
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, limit);
}

export async function overviewData(db: Db) {
  const now = new Date();
  const [cfg, counts, slots, providers, jobs, generatedToday, failures] = await Promise.all([
    loadSchedulerConfig(db),
    levelCounts(db),
    loadSlots(db),
    db.from('llm_provider_state').select('*').order('provider'),
    db.from('job_runs').select('*').order('created_at', { ascending: false }).limit(12),
    db.from('levels').select('id', { count: 'exact', head: true }).gte('created_at', startOfUtcDay(now)),
    db
      .from('generation_attempts')
      .select('id, job_run_id, provider, outcome, error_detail, created_at')
      .not('outcome', 'eq', 'accepted')
      .order('created_at', { ascending: false })
      .limit(8),
  ]);
  const quota = slots.filter((s) => s.enabled).reduce((n, s) => n + s.count, 0);
  return {
    cfg,
    counts,
    quota,
    generatedToday: generatedToday.count ?? 0,
    next: await nextSlots(db, slots, now),
    providers: check(providers, 'providers') as ProviderState[],
    jobs: check(jobs, 'jobs') as JobRunRow[],
    failures: check(failures, 'attempts') as Array<{ id: number; job_run_id: string; provider: string; outcome: string; error_detail: string | null; created_at: string }>,
  };
}

export interface LevelListRow {
  id: string;
  code: string;
  size: number;
  difficulty: Difficulty;
  status: 'active' | 'retired';
  source: string;
  provider: string | null;
  model: string | null;
  metrics: LevelMetrics;
  attempts: number | null;
  total_tokens: number | null;
  play_count: number;
  created_at: string;
  retired_at: string | null;
}

export interface LevelFilters {
  size?: number;
  difficulty?: Difficulty;
  status?: 'active' | 'retired';
  source?: string;
  page: number;
}

export const LEVELS_PAGE_SIZE = 25;

export async function listLevels(db: Db, f: LevelFilters) {
  let q = db
    .from('levels')
    .select('id, code, size, difficulty, status, source, provider, model, metrics, attempts, total_tokens, play_count, created_at, retired_at', { count: 'exact' })
    .order('created_at', { ascending: false });
  if (f.size) q = q.eq('size', f.size);
  if (f.difficulty) q = q.eq('difficulty', f.difficulty);
  if (f.status) q = q.eq('status', f.status);
  if (f.source) q = q.eq('source', f.source);
  const from = (f.page - 1) * LEVELS_PAGE_SIZE;
  const { data, count, error } = await q.range(from, from + LEVELS_PAGE_SIZE - 1);
  if (error) throw new Error(`levels: ${error.message}`);
  const rows = (data ?? []) as LevelListRow[];
  const used = await referencedAmong(db, rows.map((r) => r.id));
  return { rows, total: count ?? 0, used };
}

export async function referencedAmong(db: Db, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const data = check(await db.from('match_rounds').select('level_id').in('level_id', ids), 'match_rounds') as Array<{ level_id: string }>;
  return new Set(data.map((r) => r.level_id));
}

export interface LevelDetail extends LevelListRow {
  puzzle: Puzzle;
  solution: number[];
  canonical_hash: string;
  prompt_version: string | null;
  gen_mode: string | null;
  repairs: unknown;
  job_run_id: string | null;
}

export async function getLevel(db: Db, id: string) {
  const { data, error } = await db.from('levels').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const level = data as LevelDetail;
  const [used, attempts] = await Promise.all([
    db.from('match_rounds').select('id', { count: 'exact', head: true }).eq('level_id', id),
    level.job_run_id
      ? db.from('generation_attempts').select('*').eq('job_run_id', level.job_run_id).order('attempt_no')
      : db.from('generation_attempts').select('*').eq('level_id', id),
  ]);
  return { level, usedInRounds: used.count ?? 0, attempts: check(attempts, 'attempts') as AttemptRow[] };
}

export interface AttemptRow {
  id: number;
  job_run_id: string;
  attempt_no: number;
  provider: string;
  model: string;
  prompt_version: string;
  gen_mode: string;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  reasoning_tokens: number | null;
  latency_ms: number | null;
  outcome: string;
  error_detail: string | null;
  raw_response: string | null;
  level_id: string | null;
  created_at: string;
}

export const JOBS_PAGE_SIZE = 30;

export async function listJobs(db: Db, f: { status?: string; kind?: string; page: number }) {
  let q = db.from('job_runs').select('*', { count: 'exact' }).order('created_at', { ascending: false });
  if (f.status) q = q.eq('status', f.status);
  if (f.kind) q = q.eq('kind', f.kind);
  const from = (f.page - 1) * JOBS_PAGE_SIZE;
  const { data, count, error } = await q.range(from, from + JOBS_PAGE_SIZE - 1);
  if (error) throw new Error(error.message);
  return { rows: (data ?? []) as JobRunRow[], total: count ?? 0 };
}

export async function getJob(db: Db, id: string) {
  const { data, error } = await db.from('job_runs').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const [attempts, levels] = await Promise.all([
    db.from('generation_attempts').select('*').eq('job_run_id', id).order('attempt_no').order('id'),
    db.from('levels').select('id, code, difficulty, status').eq('job_run_id', id),
  ]);
  return {
    job: data as JobRunRow,
    attempts: check(attempts, 'attempts') as AttemptRow[],
    levels: check(levels, 'levels') as Array<{ id: string; code: string; difficulty: string; status: string }>,
  };
}

export async function schedulerData(db: Db): Promise<{ cfg: SchedulerConfig; slots: SlotRow[]; next: Awaited<ReturnType<typeof nextSlots>> }> {
  const [cfg, slots] = await Promise.all([loadSchedulerConfig(db), loadSlots(db)]);
  return { cfg, slots, next: await nextSlots(db, slots, new Date(), 5) };
}
