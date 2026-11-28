/**
 * Level generation pipeline (PLAN §5.4–5.5). DB-free: persistence is injected so the scheduler
 * (Sprint 2), the seed script and the probe can all reuse it.
 */
import type { Difficulty } from '@/games/path/engine/types';
import {
  InvalidOutputError,
  LlmError,
  RateLimitedError,
  type ChatMessage,
  type CompleteResult,
  type LlmProvider,
  type ProviderId,
  type RateLimitInfo,
  type ReasoningEffort,
} from '@/server/llm/provider';
import { FREEFORM_JSON_SCHEMA, GUIDED_JSON_SCHEMA } from '@/server/llm/schema';
import * as promptV1 from '@/server/llm/prompts/v1';
import { runGate, type AcceptedLevel, type GateOutcome, type GateRejection, type GenMode } from './gate';
import { defaultEngine, type EngineApi } from './engine-api';

export type GenModeSetting = GenMode | 'mixed';
export type AttemptOutcome = 'accepted' | GateRejection | 'rate_limited' | 'provider_error';
export type LevelSource = 'llm' | 'llm_repaired' | 'engine';

/** One row of `generation_attempts` (PLAN §9), minus job_run_id/id/created_at which persistence adds. */
export interface AttemptRecord {
  attempt_no: number;
  provider: ProviderId | 'engine';
  model: string;
  prompt_version: string;
  gen_mode: GenMode | 'engine';
  prompt_tokens: number | null;
  completion_tokens: number | null;
  reasoning_tokens: number | null;
  latency_ms: number | null;
  outcome: AttemptOutcome;
  error_detail: string | null;
  raw_response: string | null;
  level_id: string | null;
  /** extra (not a DB column): index of the requested level within this run */
  level_index: number;
}

export interface GeneratedLevel extends AcceptedLevel {
  source: LevelSource;
  provider: ProviderId | 'engine';
  model: string;
  prompt_version: string;
  gen_mode: GenMode | 'engine';
  attempts: number;
  total_tokens: number;
  /** Set by onAccepted persistence if it returns one. */
  id?: string;
  code?: string;
}

export interface PipelineDeps {
  providers: Partial<Record<ProviderId, LlmProvider>>;
  engine?: EngineApi;
  isDuplicate?: (hash: string) => boolean | Promise<boolean>;
  allowRelabel?: (band: Difficulty) => boolean | Promise<boolean>;
  /** Persist an accepted level. Return {duplicate:true} on a canonical_hash unique violation. */
  onAccepted?: (level: GeneratedLevel) => Promise<{ id: string; code?: string } | { duplicate: true } | void>;
  onAttempt?: (a: AttemptRecord) => void | Promise<void>;
  /** Return false to skip a provider (e.g. daily budget reached, cooldown). */
  canUseProvider?: (p: ProviderId) => boolean | Promise<boolean>;
  /** Called with a provider's rate-limit cooldown (seconds) on 429. */
  onRateLimited?: (p: ProviderId, retryAfterSeconds: number) => void | Promise<void>;
  /** Called after each provider call with its token usage. */
  onUsage?: (p: ProviderId, totalTokens: number, rateLimit: RateLimitInfo) => void | Promise<void>;
  /** Return true to stop early (time budget). The partial result is returned. */
  shouldStop?: () => boolean;
  sleep?: (ms: number) => Promise<void>;
  log?: (msg: string) => void;
  seed?: number | string;
}

export interface GenerateOptions {
  size: number;
  difficulty: Difficulty;
  count: number;
  mode: GenModeSetting;
  providerOrder: ProviderId[];
  /** attempts per provider per level, e.g. {groq:3, nim:2} */
  maxAttempts: Partial<Record<ProviderId, number>> | number;
  reasoningEffort?: ReasoningEffort;
  maxTokens?: number;
  /** min seconds between consecutive calls to the same provider */
  minSecondsBetweenCalls?: number | Partial<Record<ProviderId, number>>;
  /** wait in-process on 429 only if retry-after ≤ this (else move to next provider). */
  maxRateLimitWaitSeconds?: number;
  engineFallback?: boolean;
  /** 'mixed' mode: 1 in N levels freeform. */
  mixedFreeformEvery?: number;
  deps: PipelineDeps;
}

export interface GenerateResult {
  levels: GeneratedLevel[];
  attempts: AttemptRecord[];
  failed: number;
  stopped: boolean;
  tokens: number;
}

export const RAW_RESPONSE_LIMIT = 8 * 1024;
const truncate = (s: string | null | undefined, n = RAW_RESPONSE_LIMIT) => (s == null ? null : s.length > n ? s.slice(0, n) : s);

/** Shared per-process pacing (provider → last call epoch ms). */
const lastCallAt: Partial<Record<ProviderId, number>> = {};

export async function generateLevels(opts: GenerateOptions): Promise<GenerateResult> {
  const deps = opts.deps;
  const engine = deps.engine ?? defaultEngine;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const log = deps.log ?? (() => {});
  const rng = engine.createRng(deps.seed ?? `${Date.now()}-${Math.random()}`);
  const result: GenerateResult = { levels: [], attempts: [], failed: 0, stopped: false, tokens: 0 };
  const maxAtt = (p: ProviderId) => (typeof opts.maxAttempts === 'number' ? opts.maxAttempts : (opts.maxAttempts[p] ?? 0));
  const minGap = (p: ProviderId) =>
    1000 * (typeof opts.minSecondsBetweenCalls === 'number' ? opts.minSecondsBetweenCalls : (opts.minSecondsBetweenCalls?.[p] ?? 0));
  const record = async (a: AttemptRecord) => {
    result.attempts.push(a);
    await deps.onAttempt?.(a);
  };

  for (let li = 0; li < opts.count; li++) {
    if (deps.shouldStop?.()) {
      result.stopped = true;
      break;
    }
    const mode: GenMode =
      opts.mode === 'mixed' ? (li % (opts.mixedFreeformEvery ?? 5) === (opts.mixedFreeformEvery ?? 5) - 1 ? 'freeform' : 'guided') : opts.mode;
    let attemptNo = 0;
    let tokens = 0;
    let accepted: GeneratedLevel | null = null;

    providers: for (const pid of opts.providerOrder) {
      const provider = deps.providers[pid];
      if (!provider || maxAtt(pid) <= 0) continue;
      if (deps.canUseProvider && !(await deps.canUseProvider(pid))) {
        log(`[${pid}] skipped (canUseProvider=false)`);
        continue;
      }
      let guidedPath = mode === 'guided' ? engine.randomHamiltonianPath(opts.size, rng) : undefined;
      const initial = (): ChatMessage[] =>
        mode === 'guided'
          ? promptV1.buildGuidedMessages({ size: opts.size, difficulty: opts.difficulty, path: guidedPath! })
          : promptV1.buildFreeformMessages({ size: opts.size, difficulty: opts.difficulty });
      let messages = initial();
      let consecutiveErrors = 0;
      let rateLimitWaits = 0;

      for (let k = 0; k < maxAtt(pid); k++) {
        if (deps.shouldStop?.()) {
          result.stopped = true;
          break providers;
        }
        // pacing
        const gap = minGap(pid);
        const last = lastCallAt[pid];
        if (gap > 0 && last !== undefined) {
          const wait = last + gap - Date.now();
          if (wait > 0) {
            log(`[${pid}] pacing: sleeping ${Math.ceil(wait / 1000)}s`);
            await sleep(wait);
          }
        }
        attemptNo++;
        const base = {
          attempt_no: attemptNo,
          provider: pid,
          model: provider.model,
          prompt_version: promptV1.PROMPT_VERSION,
          gen_mode: mode,
          level_id: null,
          level_index: li,
        } as const;
        let res: CompleteResult;
        try {
          lastCallAt[pid] = Date.now();
          res = await provider.complete({
            messages,
            jsonSchema: mode === 'guided' ? GUIDED_JSON_SCHEMA : FREEFORM_JSON_SCHEMA,
            reasoningEffort: opts.reasoningEffort ?? 'medium',
            maxTokens: opts.maxTokens ?? 4000,
          });
        } catch (e) {
          if (e instanceof InvalidOutputError) {
            // Strict-mode rejection: gate whatever the model generated (often salvageable), tokens unknown.
            res = { text: e.failedGeneration, usage: { promptTokens: 0, completionTokens: 0, reasoningTokens: 0, totalTokens: 0 }, latencyMs: e.latencyMs ?? 0, provider: pid, model: provider.model, rateLimit: {} };
          } else {
            const err = e instanceof LlmError ? e : new LlmError(String(e), 'network', pid);
            const rl = err instanceof RateLimitedError;
            await record({
              ...base,
              prompt_tokens: null,
              completion_tokens: null,
              reasoning_tokens: null,
              latency_ms: err.latencyMs ?? null,
              outcome: rl ? 'rate_limited' : 'provider_error',
              error_detail: truncate(`${err.kind}${err.status ? ` ${err.status}` : ''}: ${err.message}`, 1000),
              raw_response: null,
            });
            if (rl) {
              await deps.onRateLimited?.(pid, err.retryAfterSeconds);
              const maxWait = opts.maxRateLimitWaitSeconds ?? 0;
              if (err.retryAfterSeconds <= maxWait && rateLimitWaits < 2) {
                rateLimitWaits++;
                log(`[${pid}] 429: waiting ${err.retryAfterSeconds}s`);
                await sleep(err.retryAfterSeconds * 1000 + 500);
                k--; // a rate-limited call does not consume an attempt
                continue;
              }
              log(`[${pid}] 429 (retry-after ${err.retryAfterSeconds}s): moving on`);
              continue providers;
            }
            consecutiveErrors++;
            log(`[${pid}] provider error: ${err.message}`);
            if (consecutiveErrors >= 3) continue providers;
            continue;
          }
        }
        consecutiveErrors = 0;
        tokens += res.usage.totalTokens;
        result.tokens += res.usage.totalTokens;
        await deps.onUsage?.(pid, res.usage.totalTokens, res.rateLimit);

        let gate: GateOutcome;
        try {
          gate = await runGate({
            text: res.text,
            mode,
            size: opts.size,
            difficulty: opts.difficulty,
            guidedPath,
            isDuplicate: deps.isDuplicate,
            allowRelabel: deps.allowRelabel,
            engine,
          });
        } catch (e) {
          gate = { ok: false, outcome: 'invalid_schema', detail: `gate error: ${e instanceof Error ? e.message : String(e)}`, feedback: ['Your answer could not be processed; follow the format exactly.'] };
        }
        const usageCols = {
          prompt_tokens: res.usage.promptTokens,
          completion_tokens: res.usage.completionTokens,
          reasoning_tokens: res.usage.reasoningTokens,
          latency_ms: res.latencyMs,
          raw_response: truncate(res.text),
        };

        if (gate.ok) {
          const lvl: GeneratedLevel = {
            ...gate.level,
            source: gate.level.repaired ? 'llm_repaired' : 'llm',
            provider: pid,
            model: res.model,
            prompt_version: promptV1.PROMPT_VERSION,
            gen_mode: mode,
            attempts: attemptNo,
            total_tokens: tokens,
          };
          const saved = await deps.onAccepted?.(lvl);
          if (saved && 'duplicate' in saved) {
            await record({ ...base, ...usageCols, outcome: 'duplicate', error_detail: 'unique violation on insert' });
            messages = [...initial(), { role: 'assistant', content: res.text.slice(0, 2000) }, promptV1.buildFeedbackMessage(['This level duplicates an existing one; choose different checkpoints and walls.'])];
            continue;
          }
          if (saved) {
            lvl.id = saved.id;
            lvl.code = saved.code;
          }
          await record({ ...base, ...usageCols, outcome: 'accepted', error_detail: lvl.relabelled ? `relabelled ${lvl.requestedDifficulty}->${lvl.difficulty}` : null, level_id: lvl.id ?? null });
          log(`[${pid}] #${attemptNo} accepted ${lvl.difficulty}${lvl.relabelled ? ' (relabelled)' : ''}${lvl.repaired ? ' (repaired)' : ''} tokens=${res.usage.totalTokens} ${res.latencyMs}ms`);
          accepted = lvl;
          break providers;
        }
        await record({ ...base, ...usageCols, outcome: gate.outcome, error_detail: truncate(gate.detail, 1000) });
        log(`[${pid}] #${attemptNo} ${gate.outcome}: ${gate.detail} tokens=${res.usage.totalTokens} ${res.latencyMs}ms`);
        if (gate.outcome === 'duplicate' && mode === 'guided') {
          guidedPath = engine.randomHamiltonianPath(opts.size, rng);
          messages = initial();
        } else {
          messages = [...initial(), { role: 'assistant', content: res.text.slice(0, 2000) }, promptV1.buildFeedbackMessage(gate.feedback)];
        }
      }
    }

    if (!accepted && opts.engineFallback && !result.stopped) {
      accepted = await engineFallback(opts, engine, rng, attemptNo, tokens, record, deps, li);
    }
    if (accepted) result.levels.push(accepted);
    else if (!result.stopped) result.failed++;
  }
  return result;
}

async function engineFallback(
  opts: GenerateOptions,
  engine: EngineApi,
  rng: () => number,
  attemptNo: number,
  tokens: number,
  record: (a: AttemptRecord) => Promise<void>,
  deps: PipelineDeps,
  levelIndex: number,
): Promise<GeneratedLevel | null> {
  for (let tries = 0; tries < 10; tries++) {
    const t0 = Date.now();
    const g = engine.generateLevel(opts.size, opts.difficulty, rng);
    const hash = engine.canonicalHash(g.puzzle);
    attemptNo++;
    const base = {
      attempt_no: attemptNo,
      provider: 'engine' as const,
      model: 'algo',
      prompt_version: 'engine',
      gen_mode: 'engine' as const,
      prompt_tokens: null,
      completion_tokens: null,
      reasoning_tokens: null,
      latency_ms: Date.now() - t0,
      raw_response: null,
      level_id: null,
      level_index: levelIndex,
    };
    if (g.metrics.band !== opts.difficulty && deps.allowRelabel && !(await deps.allowRelabel(g.metrics.band))) {
      await record({ ...base, outcome: 'out_of_band', error_detail: `rated ${g.metrics.band}, wanted ${opts.difficulty}` });
      continue;
    }
    if (deps.isDuplicate && (await deps.isDuplicate(hash))) {
      await record({ ...base, outcome: 'duplicate', error_detail: hash });
      continue;
    }
    const lvl: GeneratedLevel = {
      size: opts.size,
      difficulty: g.metrics.band,
      requestedDifficulty: opts.difficulty,
      relabelled: g.metrics.band !== opts.difficulty,
      puzzle: g.puzzle,
      solution: g.solution,
      metrics: g.metrics,
      canonicalHash: hash,
      repairs: [],
      repaired: false,
      source: 'engine',
      provider: 'engine',
      model: 'algo',
      prompt_version: 'engine',
      gen_mode: 'engine',
      attempts: attemptNo,
      total_tokens: tokens,
    };
    const saved = await deps.onAccepted?.(lvl);
    if (saved && 'duplicate' in saved) {
      await record({ ...base, outcome: 'duplicate', error_detail: 'unique violation on insert' });
      continue;
    }
    if (saved) {
      lvl.id = saved.id;
      lvl.code = saved.code;
    }
    await record({ ...base, outcome: 'accepted', error_detail: null, level_id: lvl.id ?? null });
    return lvl;
  }
  return null;
}
