/**
 * Level persistence (Supabase, service role). Functions take the client explicitly so tsx scripts can
 * pass their own (src/lib/supabase/admin.ts imports `server-only`, which throws outside Next).
 * In Next server code use `getAdminDb()` from './admin-store'.
 *
 * Tables/columns: PLAN §9 (`levels`, `job_runs`, `generation_attempts`).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Difficulty } from '@/games/path/engine/types';
import { DIFFICULTY_LETTER } from './bands';
import type { AttemptRecord, GeneratedLevel, PipelineDeps } from './pipeline';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = SupabaseClient<any, any, any>;

export function codePrefix(size: number, difficulty: Difficulty) {
  return `${DIFFICULTY_LETTER[difficulty]}${size}-`;
}
export function formatLevelCode(size: number, difficulty: Difficulty, seq: number) {
  return `${codePrefix(size, difficulty)}${String(seq).padStart(4, '0')}`;
}

export async function countLevels(db: Db, size: number, difficulty: Difficulty, status: 'active' | 'retired' | 'any' = 'active'): Promise<number> {
  let q = db.from('levels').select('id', { count: 'exact', head: true }).eq('size', size).eq('difficulty', difficulty);
  if (status !== 'any') q = q.eq('status', status);
  const { count, error } = await q;
  if (error) throw new Error(`countLevels: ${error.message}`);
  return count ?? 0;
}

export async function levelExistsByHash(db: Db, hash: string): Promise<boolean> {
  const { data, error } = await db.from('levels').select('id').eq('canonical_hash', hash).limit(1);
  if (error) throw new Error(`levelExistsByHash: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

/** Next free code for the bucket, e.g. "M7-0042" (codes are never reused, even after deletes). */
export async function nextLevelCode(db: Db, size: number, difficulty: Difficulty): Promise<string> {
  const prefix = codePrefix(size, difficulty);
  const { data, error } = await db.from('levels').select('code').like('code', `${prefix}%`).order('code', { ascending: false }).limit(1);
  if (error) throw new Error(`nextLevelCode: ${error.message}`);
  const last = data?.[0]?.code as string | undefined;
  const seq = last ? Number(last.slice(prefix.length)) + 1 : 1;
  return formatLevelCode(size, difficulty, Number.isFinite(seq) ? seq : 1);
}

export type InsertLevelResult = { id: string; code: string } | { duplicate: true };

export async function insertLevel(db: Db, lvl: GeneratedLevel, opts: { jobRunId?: string | null } = {}): Promise<InsertLevelResult> {
  for (let tries = 0; tries < 5; tries++) {
    const code = await nextLevelCode(db, lvl.size, lvl.difficulty);
    const row = {
      code,
      size: lvl.size,
      difficulty: lvl.difficulty,
      puzzle: { size: lvl.puzzle.size, checkpoints: lvl.puzzle.checkpoints, walls: lvl.puzzle.walls },
      solution: lvl.solution,
      canonical_hash: lvl.canonicalHash,
      metrics: lvl.metrics,
      status: 'active',
      source: lvl.source,
      provider: lvl.provider,
      model: lvl.model,
      prompt_version: lvl.prompt_version,
      gen_mode: lvl.gen_mode,
      attempts: lvl.attempts,
      total_tokens: lvl.total_tokens,
      repairs: lvl.relabelled ? [...lvl.repairs, { type: 'relabelled', from: lvl.requestedDifficulty, to: lvl.difficulty }] : lvl.repairs,
      job_run_id: opts.jobRunId ?? null,
    };
    const { data, error } = await db.from('levels').insert(row).select('id, code').single();
    if (!error && data) return { id: data.id as string, code: data.code as string };
    if (error?.code === '23505') {
      if (/canonical_hash/.test(error.message + (error.details ?? ''))) return { duplicate: true };
      continue; // code collision with a concurrent insert: recompute
    }
    throw new Error(`insertLevel: ${error?.message ?? 'no data'}`);
  }
  throw new Error('insertLevel: could not allocate a unique code');
}

export interface JobRunInput {
  kind: 'scheduled' | 'manual' | 'seed';
  size: number;
  difficulty: Difficulty;
  requested: number;
  slotId?: string | null;
  runDate?: string | null;
  requestedBy?: string | null;
  status?: 'pending' | 'running';
}

export async function createJobRun(db: Db, j: JobRunInput): Promise<string> {
  const { data, error } = await db
    .from('job_runs')
    .insert({
      kind: j.kind,
      size: j.size,
      difficulty: j.difficulty,
      requested: j.requested,
      slot_id: j.slotId ?? null,
      run_date: j.runDate ?? null,
      requested_by: j.requestedBy ?? null,
      status: j.status ?? 'running',
      started_at: (j.status ?? 'running') === 'running' ? new Date().toISOString() : null,
    })
    .select('id')
    .single();
  if (error || !data) throw new Error(`createJobRun: ${error?.message ?? 'no data'}`);
  return data.id as string;
}

export interface JobRunPatch {
  status?: 'pending' | 'running' | 'succeeded' | 'partial' | 'failed' | 'cancelled';
  produced?: number;
  attempts?: number;
  tokens?: number;
  last_error?: string | null;
  finished_at?: string | null;
}

export async function updateJobRun(db: Db, id: string, patch: JobRunPatch): Promise<void> {
  const { error } = await db.from('job_runs').update(patch).eq('id', id);
  if (error) throw new Error(`updateJobRun: ${error.message}`);
}

export async function insertAttempt(db: Db, jobRunId: string, a: AttemptRecord): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { level_index, ...cols } = a;
  const { error } = await db.from('generation_attempts').insert({ ...cols, job_run_id: jobRunId });
  if (error) throw new Error(`insertAttempt: ${error.message}`);
}

/** Ready-made pipeline persistence callbacks bound to one job run. */
export function pipelinePersistence(db: Db, jobRunId: string): Pick<PipelineDeps, 'isDuplicate' | 'onAccepted' | 'onAttempt'> {
  return {
    isDuplicate: (hash) => levelExistsByHash(db, hash),
    onAccepted: async (lvl) => insertLevel(db, lvl, { jobRunId }),
    onAttempt: (a) => insertAttempt(db, jobRunId, a),
  };
}
