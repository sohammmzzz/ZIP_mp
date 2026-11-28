/**
 * Level retention (PLAN §6.6). `selectRetention` is pure (unit-tested); `dryRunRetention` /
 * `applyRetention` load from / write to the DB with a service-role client.
 *
 * Hard rule: a level referenced by any match_rounds row is never deleted (the FK is
 * ON DELETE RESTRICT); when the policy says delete, such levels are retired instead.
 */
import type { Db } from '@/server/levels/store';

export type RetentionMode = 'none' | 'keep_newest_n' | 'retire_older_than_days';
export type RetentionAction = 'retire' | 'delete';

export interface RetentionPolicy {
  mode: RetentionMode;
  keep_n_per_bucket: number;
  max_age_days: number;
  action: RetentionAction;
  purge_retired_after_days: number | null;
  last_run_at?: string | null;
}

export interface RetentionLevel {
  id: string;
  code: string;
  size: number;
  difficulty: string;
  status: 'active' | 'retired';
  created_at: string;
  retired_at: string | null;
}

export interface RetentionPlan {
  /** active levels to set status=retired (includes referenced levels the policy wanted deleted) */
  retire: RetentionLevel[];
  /** levels to delete permanently (never referenced) */
  delete: RetentionLevel[];
  /** subset of `retire`: wanted delete, but referenced by a match round */
  protectedFromDelete: RetentionLevel[];
  /** retired levels past purge_retired_after_days (subset of `delete`) */
  purge: RetentionLevel[];
}

const DAY = 86_400_000;

export function selectRetention(levels: RetentionLevel[], policy: RetentionPolicy, now: Date, referenced: Set<string>): RetentionPlan {
  const plan: RetentionPlan = { retire: [], delete: [], protectedFromDelete: [], purge: [] };
  const targets: RetentionLevel[] = [];
  const active = levels.filter((l) => l.status === 'active');

  if (policy.mode === 'keep_newest_n') {
    const n = Math.max(0, Math.floor(policy.keep_n_per_bucket));
    const buckets = new Map<string, RetentionLevel[]>();
    for (const l of active) {
      const k = `${l.size}|${l.difficulty}`;
      const arr = buckets.get(k) ?? [];
      arr.push(l);
      buckets.set(k, arr);
    }
    for (const arr of buckets.values()) {
      arr.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id));
      targets.push(...arr.slice(n));
    }
  } else if (policy.mode === 'retire_older_than_days') {
    const cutoff = now.getTime() - Math.max(0, policy.max_age_days) * DAY;
    for (const l of active) if (Date.parse(l.created_at) < cutoff) targets.push(l);
  }

  for (const l of targets) {
    if (policy.action === 'delete' && !referenced.has(l.id)) plan.delete.push(l);
    else {
      plan.retire.push(l);
      if (policy.action === 'delete') plan.protectedFromDelete.push(l);
    }
  }

  if (policy.purge_retired_after_days != null && policy.purge_retired_after_days >= 0) {
    const cutoff = now.getTime() - policy.purge_retired_after_days * DAY;
    for (const l of levels) {
      if (l.status !== 'retired' || referenced.has(l.id)) continue;
      const since = Date.parse(l.retired_at ?? l.created_at);
      if (since < cutoff) {
        plan.purge.push(l);
        plan.delete.push(l);
      }
    }
  }
  return plan;
}

export interface RetentionSummary {
  mode: RetentionMode;
  action: RetentionAction;
  retire: number;
  delete: number;
  protectedFromDelete: number;
  purge: number;
  /** a few example codes for the UI */
  sample: { retire: string[]; delete: string[] };
}

export function summarize(plan: RetentionPlan, policy: RetentionPolicy): RetentionSummary {
  return {
    mode: policy.mode,
    action: policy.action,
    retire: plan.retire.length,
    delete: plan.delete.length,
    protectedFromDelete: plan.protectedFromDelete.length,
    purge: plan.purge.length,
    sample: { retire: plan.retire.slice(0, 12).map((l) => l.code), delete: plan.delete.slice(0, 12).map((l) => l.code) },
  };
}

// ── DB ──────────────────────────────────────────────────

const PAGE = 1000;

async function fetchAll<T>(load: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await load(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

export async function loadRetentionPolicy(db: Db): Promise<RetentionPolicy> {
  const { data, error } = await db.from('retention_policy').select('*').eq('id', 1).maybeSingle();
  if (error) throw new Error(`retention_policy: ${error.message}`);
  return (data as RetentionPolicy | null) ?? { mode: 'none', keep_n_per_bucket: 200, max_age_days: 90, action: 'retire', purge_retired_after_days: null };
}

export async function loadReferencedLevelIds(db: Db): Promise<Set<string>> {
  const rows = await fetchAll<{ level_id: string }>((a, b) => db.from('match_rounds').select('level_id').order('level_id').range(a, b));
  return new Set(rows.map((r) => r.level_id));
}

async function loadLevels(db: Db): Promise<RetentionLevel[]> {
  return fetchAll<RetentionLevel>((a, b) =>
    db.from('levels').select('id, code, size, difficulty, status, created_at, retired_at').order('created_at', { ascending: false }).order('id').range(a, b),
  );
}

export async function dryRunRetention(db: Db, policyOverride?: RetentionPolicy, now = new Date()): Promise<{ plan: RetentionPlan; summary: RetentionSummary }> {
  const policy = policyOverride ?? (await loadRetentionPolicy(db));
  const [levels, referenced] = await Promise.all([loadLevels(db), loadReferencedLevelIds(db)]);
  const plan = selectRetention(levels, policy, now, referenced);
  return { plan, summary: summarize(plan, policy) };
}

export interface RetentionResult extends RetentionSummary {
  retired: number;
  deleted: number;
  /** deletes that hit the FK (referenced since planning) and were retired instead */
  deleteFellBackToRetire: number;
}

function chunks<T>(arr: T[], n = 100): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

export async function retireLevels(db: Db, ids: string[]): Promise<number> {
  let n = 0;
  for (const c of chunks(ids)) {
    const { data, error } = await db.from('levels').update({ status: 'retired', retired_at: new Date().toISOString() }).in('id', c).eq('status', 'active').select('id');
    if (error) throw new Error(`retire: ${error.message}`);
    n += data?.length ?? 0;
  }
  return n;
}

/** Delete levels never used by a match round; referenced ones are retired. → counts */
export async function deleteLevelsSafely(db: Db, ids: string[]): Promise<{ deleted: number; retired: number }> {
  const referenced = await loadReferencedLevelIds(db);
  const safe = ids.filter((id) => !referenced.has(id));
  const blocked = ids.filter((id) => referenced.has(id));
  let deleted = 0;
  let retired = blocked.length ? await retireLevels(db, blocked) : 0;
  for (const c of chunks(safe)) {
    const { data, error } = await db.from('levels').delete().in('id', c).select('id');
    if (error) {
      if (error.code === '23503') {
        // became referenced in the meantime: retire one by one where needed
        for (const id of c) {
          const r = await db.from('levels').delete().eq('id', id).select('id');
          if (r.error) retired += await retireLevels(db, [id]);
          else deleted += r.data?.length ?? 0;
        }
        continue;
      }
      throw new Error(`delete: ${error.message}`);
    }
    deleted += data?.length ?? 0;
  }
  return { deleted, retired };
}

export async function applyRetention(db: Db, now = new Date()): Promise<RetentionResult> {
  const policy = await loadRetentionPolicy(db);
  const { plan, summary } = await dryRunRetention(db, policy, now);
  const retired = await retireLevels(db, plan.retire.map((l) => l.id));
  const del = await deleteLevelsSafely(db, plan.delete.map((l) => l.id));
  await db.from('retention_policy').update({ last_run_at: now.toISOString() }).eq('id', 1);
  return { ...summary, retired: retired + del.retired, deleted: del.deleted, deleteFellBackToRetire: del.retired };
}
