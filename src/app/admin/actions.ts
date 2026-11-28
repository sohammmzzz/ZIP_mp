'use server';

/**
 * Admin Server Actions (PLAN §7.2). Each: requireAdmin() → validate → service-role write →
 * admin_audit_log → refresh(). Signature fits useActionState: (prev, formData) → ActionResult.
 */
import { refresh } from 'next/cache';
import { z } from 'zod';
import { requireAdmin } from '@/server/auth/requireAdmin';
import { getAdminDb } from '@/server/levels/admin-store';
import { writeAudit } from '@/server/admin/audit';
import { referencedAmong } from '@/server/admin/data';
import { applyRetention, dryRunRetention, retireLevels, type RetentionPolicy } from '@/server/scheduler/retention';
import { runTick } from '@/server/scheduler/tick';
import { isValidTimeZone } from '@/server/scheduler/slots';
import type { ActionResult } from './_components/types';

const fail = (message: string, hint?: string): ActionResult => ({ ok: false, message, hint });
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function ctx() {
  const { admin } = await requireAdmin();
  return { adminId: admin.id, db: getAdminDb() };
}

const bool = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return v === 'on' || v === 'true' || v === '1';
};
const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === 'string' ? v.trim() : '';
};

// ── Pause all / resume ──────────────────────────────────

export async function setFrozenAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { adminId, db } = await ctx();
  const frozen = bool(fd, 'frozen');
  const { error } = await db.from('scheduler_config').update({ frozen, updated_at: new Date().toISOString(), updated_by: adminId }).eq('id', 1);
  if (error) return fail(error.message);
  await writeAudit(db, adminId, frozen ? 'scheduler.pause_all' : 'scheduler.resume', {});
  refresh();
  return { ok: true, message: frozen ? 'Paused: no generation and no retention until you resume.' : 'Resumed.' };
}

export async function runTickNowAction(): Promise<ActionResult> {
  const { adminId, db } = await ctx();
  try {
    const summary = await runTick({ db, trigger: 'admin', budgetMs: 150_000, callReserveMs: 75_000 });
    await writeAudit(db, adminId, 'scheduler.tick_now', { skipped: summary.skipped ?? null, jobs: summary.jobs.length });
    refresh();
    if (summary.skipped === 'locked') return fail('Another tick is running right now; try again in a few minutes.');
    return { ok: summary.ok, message: summary.skipped === 'frozen' ? 'Scheduler is paused (housekeeping only).' : `Tick done in ${Math.round(summary.durationMs / 1000)}s.`, details: summary };
  } catch (e) {
    return fail(errMsg(e));
  }
}

// ── Levels ──────────────────────────────────────────────

export async function levelsAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { adminId, db } = await ctx();
  const ids = fd.getAll('ids').filter((v): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v));
  const op = str(fd, 'op');
  if (!ids.length) return fail('Select at least one level.');
  if (!['retire', 'restore', 'delete'].includes(op)) return fail('Unknown action.');
  try {
    if (op === 'retire') {
      const n = await retireLevels(db, ids);
      await writeAudit(db, adminId, 'levels.retire', { ids, changed: n });
      refresh();
      return { ok: true, message: `Retired ${n} level${n === 1 ? '' : 's'}.` };
    }
    if (op === 'restore') {
      const { data, error } = await db.from('levels').update({ status: 'active', retired_at: null }).in('id', ids).eq('status', 'retired').select('id');
      if (error) return fail(error.message);
      await writeAudit(db, adminId, 'levels.restore', { ids, changed: data?.length ?? 0 });
      refresh();
      return { ok: true, message: `Restored ${data?.length ?? 0} level(s).` };
    }
    // delete: never a level used in a match round (FK restrict) → offer retire instead
    const used = await referencedAmong(db, ids);
    const safe = ids.filter((id) => !used.has(id));
    let deleted = 0;
    if (safe.length) {
      const { data, error } = await db.from('levels').delete().in('id', safe).select('id');
      if (error) return fail(error.code === '23503' ? 'A level was just used in a match; retire it instead.' : error.message);
      deleted = data?.length ?? 0;
    }
    await writeAudit(db, adminId, 'levels.delete', { ids: safe, deleted, blocked: [...used] });
    refresh();
    if (used.size) {
      const { data } = await db.from('levels').select('code').in('id', [...used]);
      const codes = (data ?? []).map((r) => r.code as string).join(', ');
      return {
        ok: deleted > 0,
        message: `Deleted ${deleted}. ${used.size} level(s) are used in matches and can't be deleted: ${codes}.`,
        hint: 'Retire them instead: they stay in history but are never picked again.',
      };
    }
    return { ok: true, message: `Deleted ${deleted} level(s).` };
  } catch (e) {
    return fail(errMsg(e));
  }
}

// ── Generate ────────────────────────────────────────────

const generateSchema = z.object({
  size: z.enum(['6', '7', 'both']),
  difficulty: z.enum(['easy', 'medium', 'hard', 'all']),
  count: z.coerce.number().int().min(1).max(20),
  mode: z.enum(['guided', 'freeform', 'mixed']),
  provider: z.enum(['auto', 'groq', 'nim', 'engine']),
  effort: z.enum(['default', 'low', 'medium', 'high']),
});

export async function generateAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { adminId, db } = await ctx();
  const parsed = generateSchema.safeParse(Object.fromEntries(['size', 'difficulty', 'count', 'mode', 'provider', 'effort'].map((k) => [k, str(fd, k)])));
  if (!parsed.success) return fail(`Invalid input: ${parsed.error.issues[0]?.path.join('.')} ${parsed.error.issues[0]?.message}`);
  const v = parsed.data;
  const runNow = bool(fd, 'runNow');
  const sizes = v.size === 'both' ? [6, 7] : [Number(v.size)];
  const diffs = v.difficulty === 'all' ? ['easy', 'medium', 'hard'] : [v.difficulty];
  const options = { provider: v.provider, mode: v.mode, ...(v.effort !== 'default' ? { effort: v.effort } : {}) };
  const rows = sizes.flatMap((size) =>
    diffs.map((difficulty) => ({ kind: 'manual', size, difficulty, requested: v.count, status: 'pending', requested_by: adminId, progress: { options } })),
  );
  const { data, error } = await db.from('job_runs').insert(rows).select('id');
  if (error) return fail(error.message);
  const ids = (data ?? []).map((r) => r.id as string);
  await writeAudit(db, adminId, 'generate.create', { jobs: ids, ...v, runNow });
  if (!runNow) {
    refresh();
    return { ok: true, message: `Queued ${ids.length} job(s); the next tick picks them up (manual jobs go first).` };
  }
  try {
    const deadline = Date.now() + 200_000;
    const summaries = [];
    for (const id of ids) {
      const left = deadline - Date.now();
      if (left < 90_000) break;
      const s = await runTick({ db, onlyJobId: id, trigger: 'admin-run-now', budgetMs: Math.min(left, 170_000), callReserveMs: 75_000 });
      summaries.push(s);
      if (s.skipped) break;
    }
    refresh();
    const first = summaries[0];
    if (first?.skipped === 'locked') return { ok: true, message: `Queued ${ids.length} job(s). The scheduler is busy right now, so they'll run on the next tick.` };
    if (first?.skipped === 'frozen') return { ok: true, message: `Queued ${ids.length} job(s), but the scheduler is paused. Resume to run them.` };
    const produced = summaries.flatMap((s) => s.jobs).flatMap((j) => j.levels);
    return {
      ok: true,
      message: `Ran for ${Math.round(summaries.reduce((n, s) => n + s.durationMs, 0) / 1000)}s: ${produced.length} level(s) made${produced.length ? ` (${produced.join(', ')})` : ''}. Anything unfinished continues on the next tick.`,
      details: summaries.map((s) => ({ jobs: s.jobs, providers: s.providers, waiting: s.waiting, errors: s.errors })),
    };
  } catch (e) {
    return fail(`Jobs queued, but running now failed: ${errMsg(e)}`);
  }
}

// ── Jobs ────────────────────────────────────────────────

export async function jobAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { adminId, db } = await ctx();
  const id = str(fd, 'id');
  const op = str(fd, 'op');
  const { data: job, error } = await db.from('job_runs').select('*').eq('id', id).maybeSingle();
  if (error || !job) return fail(error?.message ?? 'Job not found.');
  if (op === 'retry') {
    if (!['failed', 'partial', 'cancelled'].includes(job.status)) return fail(`Job is ${job.status}; only failed/partial/cancelled jobs can be retried.`);
    const progress = { ...(job.progress ?? {}), failures: 0, waiting: null };
    const { error: e } = await db.from('job_runs').update({ status: 'pending', finished_at: null, progress }).eq('id', id);
    if (e) return fail(e.message);
    await writeAudit(db, adminId, 'jobs.retry', { id });
    refresh();
    return { ok: true, message: 'Job re-queued.' };
  }
  if (op === 'cancel') {
    if (!['pending', 'running'].includes(job.status)) return fail(`Job is already ${job.status}.`);
    const { error: e } = await db.from('job_runs').update({ status: 'cancelled', finished_at: new Date().toISOString() }).eq('id', id);
    if (e) return fail(e.message);
    await writeAudit(db, adminId, 'jobs.cancel', { id });
    refresh();
    return { ok: true, message: 'Job cancelled.' };
  }
  if (op === 'run') {
    if (!['pending', 'running'].includes(job.status)) return fail(`Job is ${job.status}; retry it first.`);
    if (job.kind === 'seed' && job.status === 'running' && !job.progress?.scheduler) return fail('This seed job is being run by the seed script.');
    try {
      const s = await runTick({ db, onlyJobId: id, trigger: 'admin-run-job', budgetMs: 170_000, callReserveMs: 75_000 });
      await writeAudit(db, adminId, 'jobs.run_now', { id, skipped: s.skipped ?? null });
      refresh();
      if (s.skipped === 'locked') return fail('The scheduler is busy; try again in a few minutes.');
      if (s.skipped === 'frozen') return fail('The scheduler is paused.');
      return { ok: true, message: `Ran ${Math.round(s.durationMs / 1000)}s.`, details: s.jobs };
    } catch (e) {
      return fail(errMsg(e));
    }
  }
  return fail('Unknown action.');
}

// ── Scheduler config & slots ────────────────────────────

const configSchema = z.object({
  gen_mode: z.enum(['guided', 'freeform', 'mixed']),
  provider_order: z.enum(['groq,nim', 'nim,groq', 'groq', 'nim']),
  max_attempts_groq: z.coerce.number().int().min(0).max(10),
  max_attempts_nim: z.coerce.number().int().min(0).max(10),
  min_seconds_between_calls: z.coerce.number().int().min(0).max(3600),
  groq_daily_token_budget: z.coerce.number().int().min(0).max(100_000_000),
  budget_stop_ratio: z.coerce.number().min(0).max(1),
  reasoning_effort: z.enum(['low', 'medium', 'high']),
});

export async function saveConfigAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { adminId, db } = await ctx();
  const parsed = configSchema.safeParse(Object.fromEntries(Object.keys(configSchema.shape).map((k) => [k, str(fd, k)])));
  if (!parsed.success) return fail(`Invalid ${parsed.error.issues[0]?.path.join('.')}: ${parsed.error.issues[0]?.message}`);
  const patch = {
    ...parsed.data,
    provider_order: parsed.data.provider_order.split(','),
    generation_enabled: bool(fd, 'generation_enabled'),
    retention_enabled: bool(fd, 'retention_enabled'),
    engine_fallback_enabled: bool(fd, 'engine_fallback_enabled'),
    updated_at: new Date().toISOString(),
    updated_by: adminId,
  };
  const { error } = await db.from('scheduler_config').update(patch).eq('id', 1);
  if (error) return fail(error.message);
  await writeAudit(db, adminId, 'scheduler.config', patch);
  refresh();
  return { ok: true, message: 'Scheduler settings saved.' };
}

const slotSchema = z.object({
  local_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'use HH:MM'),
  timezone: z.string().min(1).refine(isValidTimeZone, 'unknown IANA timezone'),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  size: z.coerce.number().int().refine((n) => n === 6 || n === 7, 'size must be 6 or 7'),
  count: z.coerce.number().int().min(1).max(20),
});

export async function saveSlotAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { adminId, db } = await ctx();
  const id = str(fd, 'id');
  const op = str(fd, 'op') || 'save';
  if (op === 'delete') {
    if (!id) return fail('Missing slot.');
    const { error } = await db.from('generation_slots').delete().eq('id', id);
    if (error) return fail(error.message);
    await writeAudit(db, adminId, 'slots.delete', { id });
    refresh();
    return { ok: true, message: 'Slot removed.' };
  }
  const parsed = slotSchema.safeParse(Object.fromEntries(['local_time', 'timezone', 'difficulty', 'size', 'count'].map((k) => [k, str(fd, k)])));
  if (!parsed.success) return fail(`Invalid ${parsed.error.issues[0]?.path.join('.')}: ${parsed.error.issues[0]?.message}`);
  const row = { ...parsed.data, enabled: bool(fd, 'enabled') };
  const res = id ? await db.from('generation_slots').update(row).eq('id', id) : await db.from('generation_slots').insert(row);
  if (res.error) return fail(res.error.message);
  await writeAudit(db, adminId, id ? 'slots.update' : 'slots.create', { id: id || null, ...row });
  refresh();
  return { ok: true, message: id ? 'Slot saved.' : 'Slot added.' };
}

// ── Retention ───────────────────────────────────────────

const retentionSchema = z.object({
  mode: z.enum(['none', 'keep_newest_n', 'retire_older_than_days']),
  keep_n_per_bucket: z.coerce.number().int().min(0).max(100_000),
  max_age_days: z.coerce.number().int().min(0).max(36_500),
  action: z.enum(['retire', 'delete']),
  purge_retired_after_days: z
    .string()
    .transform((s) => (s === '' ? null : Number(s)))
    .refine((n) => n === null || (Number.isInteger(n) && n >= 0), 'whole number of days, or empty'),
});

function parseRetention(fd: FormData) {
  return retentionSchema.safeParse(Object.fromEntries(['mode', 'keep_n_per_bucket', 'max_age_days', 'action', 'purge_retired_after_days'].map((k) => [k, str(fd, k)])));
}

export async function retentionAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { adminId, db } = await ctx();
  const op = str(fd, 'op');
  const parsed = parseRetention(fd);
  if (!parsed.success) return fail(`Invalid ${parsed.error.issues[0]?.path.join('.')}: ${parsed.error.issues[0]?.message}`);
  const policy = parsed.data as RetentionPolicy;
  try {
    if (op === 'preview') {
      const { summary } = await dryRunRetention(db, policy);
      return {
        ok: true,
        message: `Policy would retire ${summary.retire}, delete ${summary.delete}${summary.protectedFromDelete ? ` (${summary.protectedFromDelete} used in matches → retired instead)` : ''}${summary.purge ? `, incl. purging ${summary.purge} long-retired` : ''}.`,
        details: summary.sample,
      };
    }
    const { error } = await db.from('retention_policy').update(policy).eq('id', 1);
    if (error) return fail(error.message);
    await writeAudit(db, adminId, 'retention.save', policy as unknown as Record<string, unknown>);
    if (op === 'run') {
      const { data: cfg } = await db.from('scheduler_config').select('frozen').eq('id', 1).maybeSingle();
      if (cfg?.frozen) {
        refresh();
        return fail('Policy saved, but the scheduler is paused (Pause all also stops retention).');
      }
      const r = await applyRetention(db);
      await writeAudit(db, adminId, 'retention.run', r as unknown as Record<string, unknown>);
      refresh();
      return { ok: true, message: `Retention ran: retired ${r.retired}, deleted ${r.deleted}.`, details: r };
    }
    refresh();
    return { ok: true, message: 'Retention policy saved.' };
  } catch (e) {
    return fail(errMsg(e));
  }
}
