/**
 * The scheduler tick (PLAN §6.2). Called every ~10 minutes by Vercel Schedules via
 * /api/internal/scheduler/tick, by scripts/tick-local.ts in dev, and by the admin "run now" action.
 *
 * 1. lock (try_scheduler_lock lease)          5. run jobs, one level at a time, until the time budget
 * 2. read scheduler_config (frozen → no gen)  6. retention once a day (enabled & not frozen)
 * 3. housekeeping (run_housekeeping)          7. release the lock, return a JSON summary
 * 4. create today's due slot jobs (idempotent: unique (slot_id, run_date))
 *
 * No `server-only` import so tsx scripts / tests can use it; pass the service-role client in.
 */
import { createGroqProvider, createNimProvider, type LlmProvider, type ProviderId } from '@/server/llm';
import { generateLevels, type AttemptRecord, type GenModeSetting } from '@/server/levels/pipeline';
import { pipelinePersistence, updateJobRun, type Db } from '@/server/levels/store';
import type { Difficulty } from '@/games/path/engine/types';
import {
  backoffSeconds,
  groqBudgetLimit,
  inCooldown,
  loadSchedulerConfig,
  tokensToday,
  utcDate,
  type JobProgress,
  type ProviderState,
  type SchedulerConfig,
} from './config';
import { candidateRunDates, findDueSlots, jobKey, type SlotLike } from './slots';
import { applyRetention, type RetentionResult } from './retention';

export const TICK_BUDGET_MS = 240_000;
/** Don't start a new model call when fewer than this many ms of budget remain (one call ≤ ~75s). */
export const CALL_RESERVE_MS = 75_000;
export const LOCK_LEASE_SECONDS = 290;

export type JobStatus = 'pending' | 'running' | 'succeeded' | 'partial' | 'failed' | 'cancelled';

export interface JobRunRow {
  id: string;
  kind: 'scheduled' | 'manual' | 'seed';
  slot_id: string | null;
  run_date: string | null;
  size: number;
  difficulty: Difficulty;
  requested: number;
  produced: number;
  status: JobStatus;
  attempts: number;
  tokens: number;
  last_error: string | null;
  progress: JobProgress & { scheduler?: boolean };
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface TickOptions {
  db: Db;
  providers?: Partial<Record<ProviderId, LlmProvider>>;
  /** wall-time budget (default 240s) */
  budgetMs?: number;
  callReserveMs?: number;
  /** run only this job (admin "run now"); scheduled-slot creation still happens */
  onlyJobId?: string;
  trigger?: string;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  log?: (msg: string) => void;
}

export interface TickJobSummary {
  id: string;
  kind: string;
  size: number;
  difficulty: string;
  requested: number;
  produced: number;
  status: JobStatus;
  attemptsThisTick: number;
  tokensThisTick: number;
  levels: string[];
  note?: string;
}

export interface TickSummary {
  ok: boolean;
  trigger: string;
  startedAt: string;
  durationMs: number;
  skipped?: 'locked' | 'frozen';
  frozen: boolean;
  generationEnabled: boolean;
  housekeeping: unknown;
  jobsCreated: number;
  jobs: TickJobSummary[];
  providers: Record<string, { usable: boolean; tokensToday: number; cooldownUntil: string | null; reason?: string }>;
  retention: RetentionResult | { skipped: string } | null;
  stoppedForTime: boolean;
  waiting: string | null;
  errors: string[];
}

const KIND_RANK: Record<string, number> = { manual: 0, scheduled: 1, seed: 2 };

/** Order of work: manual first, then scheduled, then queued seed jobs; oldest first. */
export function orderJobs<J extends Pick<JobRunRow, 'kind' | 'created_at' | 'status' | 'progress'>>(jobs: J[]): J[] {
  return jobs
    .filter((j) => j.status === 'pending' || j.status === 'running')
    // seed jobs the seed script is running itself are not ours to resume
    .filter((j) => !(j.kind === 'seed' && j.status === 'running' && !j.progress?.scheduler))
    .sort((a, b) => (KIND_RANK[a.kind] ?? 9) - (KIND_RANK[b.kind] ?? 9) || Date.parse(a.created_at) - Date.parse(b.created_at));
}

export function defaultProviders(): Partial<Record<ProviderId, LlmProvider>> {
  const out: Partial<Record<ProviderId, LlmProvider>> = {};
  if (process.env.GROQ_API_KEY) out.groq = createGroqProvider({ timeoutMs: 70_000 });
  if (process.env.NVIDIA_NIM_API_KEY) out.nim = createNimProvider({ timeoutMs: 70_000 });
  return out;
}

/** Most failures tolerated (levels that exhausted every provider) before a job gives up. */
export const maxFailures = (requested: number) => Math.max(2, requested);

export async function runTick(opts: TickOptions): Promise<TickSummary> {
  const { db } = opts;
  const nowFn = opts.now ?? (() => new Date());
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const log = opts.log ?? ((m: string) => console.log(`[tick] ${m}`));
  const t0 = Date.now();
  const budgetMs = opts.budgetMs ?? TICK_BUDGET_MS;
  const reserveMs = Math.min(opts.callReserveMs ?? CALL_RESERVE_MS, budgetMs / 2);
  const elapsed = () => Date.now() - t0;
  const timeLeft = () => budgetMs - elapsed();
  const shouldStop = () => timeLeft() < reserveMs;

  const summary: TickSummary = {
    ok: true,
    trigger: opts.trigger ?? 'cron',
    startedAt: nowFn().toISOString(),
    durationMs: 0,
    frozen: false,
    generationEnabled: true,
    housekeeping: null,
    jobsCreated: 0,
    jobs: [],
    providers: {},
    retention: null,
    stoppedForTime: false,
    waiting: null,
    errors: [],
  };
  const finish = () => {
    summary.durationMs = elapsed();
    return summary;
  };

  // 1. lock
  const lock = await db.rpc('try_scheduler_lock', { p_lease_seconds: LOCK_LEASE_SECONDS });
  if (lock.error) throw new Error(`try_scheduler_lock: ${lock.error.message}`);
  if (lock.data !== true) {
    summary.skipped = 'locked';
    return finish();
  }

  try {
    // 2. config
    const cfg = await loadSchedulerConfig(db);
    summary.frozen = cfg.frozen;
    summary.generationEnabled = cfg.generation_enabled;

    // 3. housekeeping (game hygiene: rounds/invites; does not change the level pool)
    try {
      const hk = await db.rpc('run_housekeeping');
      if (hk.error) throw new Error(hk.error.message);
      summary.housekeeping = hk.data;
    } catch (e) {
      summary.errors.push(`housekeeping: ${msg(e)}`);
    }

    if (cfg.frozen) {
      summary.skipped = 'frozen';
      return finish();
    }

    // 4. today's scheduled jobs
    if (cfg.generation_enabled) {
      try {
        summary.jobsCreated = await createDueJobs(db, nowFn());
      } catch (e) {
        summary.errors.push(`slots: ${msg(e)}`);
      }
    }

    // 5. run jobs
    try {
      await runJobs({ db, cfg, opts, summary, nowFn, sleep, log, shouldStop, timeLeft, reserveMs });
    } catch (e) {
      summary.ok = false;
      summary.errors.push(`jobs: ${msg(e)}`);
    }

    // 6. retention, at most once per UTC day
    if (cfg.retention_enabled && !opts.onlyJobId) {
      try {
        const { data: pol } = await db.from('retention_policy').select('mode,last_run_at').eq('id', 1).maybeSingle();
        const last = pol?.last_run_at as string | null | undefined;
        if (!pol || pol.mode === 'none') summary.retention = { skipped: 'mode none' };
        else if (last && utcDate(new Date(last)) === utcDate(nowFn())) summary.retention = { skipped: 'already ran today' };
        else summary.retention = await applyRetention(db, nowFn());
      } catch (e) {
        summary.errors.push(`retention: ${msg(e)}`);
      }
    } else summary.retention = { skipped: cfg.retention_enabled ? 'run-now' : 'disabled' };

    return finish();
  } finally {
    // 7. release
    const rel = await db.rpc('release_scheduler_lock');
    if (rel.error) console.error('[tick] release_scheduler_lock failed', rel.error.message);
  }
}

/** Insert pending job_runs for every due slot without one today. → number created */
export async function createDueJobs(db: Db, now: Date): Promise<number> {
  const { data: slots, error } = await db.from('generation_slots').select('id, local_time, timezone, difficulty, size, count, enabled').eq('enabled', true);
  if (error) throw new Error(error.message);
  const list = (slots ?? []) as Array<SlotLike & { difficulty: Difficulty; size: number; count: number }>;
  if (!list.length) return 0;
  const dates = candidateRunDates(list, now);
  const { data: existing, error: e2 } = await db
    .from('job_runs')
    .select('slot_id, run_date')
    .in('slot_id', list.map((s) => s.id))
    .in('run_date', dates);
  if (e2) throw new Error(e2.message);
  const keys = new Set((existing ?? []).map((r) => jobKey(r.slot_id as string, r.run_date as string)));
  const due = findDueSlots(list, now, keys);
  if (!due.length) return 0;
  const rows = due.map(({ slot, runDate }) => ({
    kind: 'scheduled',
    slot_id: slot.id,
    run_date: runDate,
    size: slot.size,
    difficulty: slot.difficulty,
    requested: slot.count,
    status: 'pending',
  }));
  // unique (slot_id, run_date) makes this idempotent across concurrent/duplicate ticks
  const { data: ins, error: e3 } = await db.from('job_runs').upsert(rows, { onConflict: 'slot_id,run_date', ignoreDuplicates: true }).select('id');
  if (e3) throw new Error(e3.message);
  return ins?.length ?? 0;
}

interface RunCtx {
  db: Db;
  cfg: SchedulerConfig;
  opts: TickOptions;
  summary: TickSummary;
  nowFn: () => Date;
  sleep: (ms: number) => Promise<void>;
  log: (m: string) => void;
  shouldStop: () => boolean;
  timeLeft: () => number;
  reserveMs: number;
}

async function loadProviderStates(db: Db): Promise<Partial<Record<ProviderId, ProviderState>>> {
  const { data, error } = await db.from('llm_provider_state').select('*');
  if (error) throw new Error(`llm_provider_state: ${error.message}`);
  const out: Partial<Record<ProviderId, ProviderState>> = {};
  for (const r of (data ?? []) as ProviderState[]) out[r.provider] = r;
  return out;
}

async function bump(db: Db, provider: ProviderId, requests: number, tokens: number, cooldownUntil: Date | null, error: boolean | null): Promise<ProviderState | null> {
  const { data, error: e } = await db.rpc('bump_provider_usage', {
    p_provider: provider,
    p_requests: requests,
    p_tokens: tokens,
    p_cooldown_until: cooldownUntil ? cooldownUntil.toISOString() : null,
    p_error: error,
  });
  if (e) {
    console.error('[tick] bump_provider_usage failed', e.message);
    return null;
  }
  return data as ProviderState;
}

async function lastAttemptAt(db: Db): Promise<number | null> {
  const { data } = await db.from('generation_attempts').select('created_at, provider').neq('provider', 'engine').order('created_at', { ascending: false }).limit(1);
  const r = data?.[0];
  return r ? Date.parse(r.created_at as string) : null;
}

async function runJobs(ctx: RunCtx) {
  const { db, cfg, opts, summary, log } = ctx;
  const providers = opts.providers ?? defaultProviders();
  const states = await loadProviderStates(db);
  const used: Partial<Record<ProviderId, number>> = {};
  const groqLimit = groqBudgetLimit(cfg);

  const providerUsable = (p: ProviderId): { ok: boolean; reason?: string } => {
    const now = ctx.nowFn();
    if (!providers[p]) return { ok: false, reason: 'no API key' };
    const s = states[p];
    if (inCooldown(s, now)) return { ok: false, reason: `cooldown until ${s!.cooldown_until}` };
    if (p === 'groq' && tokensToday(s, now) + (used.groq ?? 0) >= groqLimit) return { ok: false, reason: `daily budget ${groqLimit} reached` };
    return { ok: true };
  };
  const reportProviders = () => {
    for (const p of ['groq', 'nim'] as ProviderId[]) {
      const u = providerUsable(p);
      summary.providers[p] = { usable: u.ok, tokensToday: tokensToday(states[p], ctx.nowFn()) + (used[p] ?? 0), cooldownUntil: states[p]?.cooldown_until ?? null, reason: u.reason };
    }
  };

  let query = db.from('job_runs').select('*').in('status', ['pending', 'running']).order('created_at', { ascending: true }).limit(100);
  if (opts.onlyJobId) query = db.from('job_runs').select('*').eq('id', opts.onlyJobId);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  let queue = orderJobs((data ?? []) as JobRunRow[]);
  // generation_enabled=false pauses the automatic schedule; admin-queued jobs still run
  if (!cfg.generation_enabled) queue = queue.filter((j) => j.kind !== 'scheduled');

  outer: for (const job of queue) {
    const progress: JobRunRow['progress'] = { ...(job.progress ?? {}), scheduler: true };
    const o = progress.options ?? {};
    const js: TickJobSummary = {
      id: job.id,
      kind: job.kind,
      size: job.size,
      difficulty: job.difficulty,
      requested: job.requested,
      produced: job.produced,
      status: job.status,
      attemptsThisTick: 0,
      tokensThisTick: 0,
      levels: [],
    };
    summary.jobs.push(js);
    let produced = job.produced;
    let attempts = job.attempts;
    let tokens = job.tokens;
    let failures = progress.failures ?? 0;
    let lastError = job.last_error;

    if (job.status === 'pending') {
      await db.from('job_runs').update({ status: 'running', started_at: job.started_at ?? new Date().toISOString(), progress }).eq('id', job.id);
      js.status = 'running';
    }

    const persist = async (status: JobStatus, finished: boolean) => {
      progress.failures = failures;
      progress.lastTickAt = new Date().toISOString();
      await updateJobRun(db, job.id, {
        status,
        produced,
        attempts,
        tokens,
        last_error: lastError,
        finished_at: finished ? new Date().toISOString() : null,
      });
      await db.from('job_runs').update({ progress }).eq('id', job.id);
      js.status = status;
      js.produced = produced;
    };

    while (produced < job.requested) {
      if (ctx.shouldStop()) {
        summary.stoppedForTime = true;
        await persist('running', false);
        break outer;
      }

      // provider order for this job
      const engineOnly = o.provider === 'engine';
      const baseOrder: ProviderId[] = o.provider === 'engine' ? [] : o.provider === 'groq' || o.provider === 'nim' ? [o.provider] : cfg.provider_order.filter((p): p is ProviderId => p === 'groq' || p === 'nim');
      const order = baseOrder.filter((p) => providerUsable(p).ok);
      const engineFallback = engineOnly || cfg.engine_fallback_enabled;
      if (!order.length && !engineFallback) {
        const why = baseOrder.map((p) => `${p}: ${providerUsable(p).reason}`).join('; ') || 'no providers configured';
        summary.waiting = why;
        progress.waiting = why;
        js.note = `waiting for a provider (${why})`;
        await persist('running', false);
        break outer; // every later job would hit the same wall
      }
      progress.waiting = null;

      // pacing across ticks / processes: min gap since the last model call anywhere
      if (order.length) {
        const gapMs = cfg.min_seconds_between_calls * 1000;
        const last = await lastAttemptAt(db);
        const wait = last ? last + gapMs - Date.now() : 0;
        if (wait > 0) {
          if (ctx.timeLeft() - wait < ctx.reserveMs) {
            summary.stoppedForTime = true;
            await persist('running', false);
            break outer;
          }
          log(`pacing: waiting ${Math.ceil(wait / 1000)}s since the last call`);
          await ctx.sleep(wait);
        }
      }

      const mode: GenModeSetting = o.mode ?? cfg.gen_mode;
      let rateLimited = false;
      const res = await generateLevels({
        size: job.size,
        difficulty: job.difficulty,
        count: 1,
        mode: mode === 'mixed' ? (Math.random() < 0.2 ? 'freeform' : 'guided') : mode,
        providerOrder: order,
        maxAttempts: { groq: cfg.max_attempts_groq, nim: cfg.max_attempts_nim },
        reasoningEffort: o.effort ?? cfg.reasoning_effort,
        maxTokens: 4000,
        minSecondsBetweenCalls: cfg.min_seconds_between_calls,
        maxRateLimitWaitSeconds: 0,
        engineFallback,
        deps: {
          providers,
          ...(() => {
            const p = pipelinePersistence(db, job.id);
            return {
              ...p,
              onAttempt: async (a: AttemptRecord) => {
                await p.onAttempt!(a);
                attempts++;
                js.attemptsThisTick++;
                if (a.provider !== 'engine' && a.outcome === 'provider_error') {
                  const s = await bump(db, a.provider, 1, 0, null, true);
                  if (s) {
                    states[a.provider] = s;
                    if (s.consecutive_errors >= 3) {
                      const until = new Date(Date.now() + backoffSeconds(s.consecutive_errors - 3) * 1000);
                      const s2 = await bump(db, a.provider, 0, 0, until, null);
                      if (s2) states[a.provider] = s2;
                    }
                  }
                }
                if (a.outcome !== 'accepted') lastError = `${a.provider} #${a.attempt_no} ${a.outcome}${a.error_detail ? `: ${a.error_detail}` : ''}`.slice(0, 500);
              },
            };
          })(),
          // slots/seed fill exact buckets (keeps the per-difficulty quota honest); manual jobs may relabel
          allowRelabel: job.kind === 'manual' ? undefined : () => false,
          canUseProvider: (p) => providerUsable(p).ok,
          onUsage: async (p, t) => {
            used[p] = (used[p] ?? 0) + t;
            tokens += t;
            js.tokensThisTick += t;
            const s = await bump(db, p, 1, t, null, false);
            if (s) {
              states[p] = s;
              used[p] = 0; // now included in the stored counter
            }
          },
          onRateLimited: async (p, retryAfter) => {
            rateLimited = true;
            const s = states[p];
            const until = new Date(Date.now() + backoffSeconds(s?.consecutive_errors ?? 0, retryAfter) * 1000);
            const ns = await bump(db, p, 1, 0, until, true);
            if (ns) states[p] = ns;
            log(`${p} rate limited; cooldown until ${until.toISOString()}`);
          },
          shouldStop: ctx.shouldStop,
          sleep: ctx.sleep,
          log: (m) => log(`${job.kind} ${job.difficulty} ${job.size}x${job.size} ${m}`),
        },
      });

      const lvl = res.levels[0];
      if (lvl) {
        produced++;
        if (lvl.code) {
          js.levels.push(lvl.code);
          progress.levelCodes = [...(progress.levelCodes ?? []), lvl.code].slice(-50);
        }
        lastError = null;
      } else if (res.stopped) {
        summary.stoppedForTime = true;
        await persist('running', false);
        break outer;
      } else {
        const onlyRateLimits = res.attempts.length === 0 || res.attempts.every((a) => a.outcome === 'rate_limited');
        if (onlyRateLimits || rateLimited) {
          // not the job's fault: keep it, try again next tick
          js.note = 'rate limited; will resume next tick';
          summary.waiting = 'rate limited';
          await persist('running', false);
          if (onlyRateLimits) break outer;
          continue;
        }
        failures++;
        if (failures >= maxFailures(job.requested)) {
          await persist(produced > 0 ? 'partial' : 'failed', true);
          continue outer;
        }
      }
      await persist(produced >= job.requested ? 'succeeded' : 'running', produced >= job.requested);
    }
    if (produced >= job.requested && js.status !== 'succeeded') await persist('succeeded', true);
  }
  reportProviders();
}

function msg(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}
