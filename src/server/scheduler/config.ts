/** scheduler_config row + manual job options (PLAN §9, §6). */
import type { ProviderId, ReasoningEffort } from '@/server/llm/provider';
import type { GenModeSetting } from '@/server/levels/pipeline';
import type { Db } from '@/server/levels/store';

export interface SchedulerConfig {
  id: number;
  frozen: boolean;
  generation_enabled: boolean;
  retention_enabled: boolean;
  gen_mode: GenModeSetting;
  provider_order: ProviderId[];
  max_attempts_groq: number;
  max_attempts_nim: number;
  engine_fallback_enabled: boolean;
  min_seconds_between_calls: number;
  groq_daily_token_budget: number;
  budget_stop_ratio: number;
  reasoning_effort: ReasoningEffort;
  lock_until: string | null;
  updated_at: string;
  updated_by: string | null;
}

export const DEFAULT_CONFIG: SchedulerConfig = {
  id: 1,
  frozen: false,
  generation_enabled: true,
  retention_enabled: false,
  gen_mode: 'guided',
  provider_order: ['groq', 'nim'],
  max_attempts_groq: 3,
  max_attempts_nim: 2,
  engine_fallback_enabled: false,
  min_seconds_between_calls: 20,
  groq_daily_token_budget: 200000,
  budget_stop_ratio: 0.85,
  reasoning_effort: 'low',
  lock_until: null,
  updated_at: new Date(0).toISOString(),
  updated_by: null,
};

export async function loadSchedulerConfig(db: Db): Promise<SchedulerConfig> {
  const { data, error } = await db.from('scheduler_config').select('*').eq('id', 1).maybeSingle();
  if (error) throw new Error(`scheduler_config: ${error.message}`);
  if (!data) return DEFAULT_CONFIG;
  return { ...DEFAULT_CONFIG, ...(data as SchedulerConfig), budget_stop_ratio: Number((data as SchedulerConfig).budget_stop_ratio) };
}

/** Options an admin can attach to a manual job (stored in job_runs.progress.options). */
export interface ManualJobOptions {
  provider?: 'auto' | ProviderId | 'engine';
  mode?: GenModeSetting;
  effort?: ReasoningEffort;
}

/** Resumable progress kept in job_runs.progress between ticks. */
export interface JobProgress {
  options?: ManualJobOptions;
  /** levels that exhausted every provider's attempts */
  failures?: number;
  levelCodes?: string[];
  lastTickAt?: string;
  waiting?: string | null;
}

export interface ProviderState {
  provider: ProviderId;
  day: string;
  requests_today: number;
  tokens_today: number;
  cooldown_until: string | null;
  consecutive_errors: number;
  updated_at: string;
}

export const utcDate = (d: Date) => d.toISOString().slice(0, 10);

/** Tokens used today (0 if the stored counter is from a previous UTC day). */
export function tokensToday(s: ProviderState | undefined, now: Date): number {
  if (!s) return 0;
  return s.day === utcDate(now) ? s.tokens_today : 0;
}

export function requestsToday(s: ProviderState | undefined, now: Date): number {
  if (!s) return 0;
  return s.day === utcDate(now) ? s.requests_today : 0;
}

export function inCooldown(s: ProviderState | undefined, now: Date): boolean {
  return Boolean(s?.cooldown_until && Date.parse(s.cooldown_until) > now.getTime());
}

/** Groq stops at groq_daily_token_budget × budget_stop_ratio (PLAN §5.6). */
export function groqBudgetLimit(cfg: Pick<SchedulerConfig, 'groq_daily_token_budget' | 'budget_stop_ratio'>): number {
  return Math.floor(cfg.groq_daily_token_budget * cfg.budget_stop_ratio);
}

/** Exponential backoff with jitter: 30s → 60s → 120s … capped at 15 min (PLAN §6.3). */
export function backoffSeconds(consecutiveErrors: number, retryAfter = 0, rand = Math.random): number {
  const base = Math.min(900, 30 * 2 ** Math.max(0, consecutiveErrors));
  const jittered = base * (0.8 + rand() * 0.4);
  return Math.ceil(Math.min(900, Math.max(retryAfter, jittered)));
}
