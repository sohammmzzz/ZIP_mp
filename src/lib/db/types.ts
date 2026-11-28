/**
 * Hand-written row types for supabase/migrations/*.sql. Keep in sync with the SQL.
 * Timestamps are ISO strings as returned by PostgREST; bigint identity ids are numbers.
 */

export type Uuid = string;
export type Timestamp = string;

export type DifficultyDb = 'easy' | 'medium' | 'hard';
export type MatchDifficulty = DifficultyDb | 'mix';
export type GridSizeDb = 6 | 7;

export type PartnershipStatus = 'pending' | 'active' | 'ended';
export type MatchStatus =
  | 'invited'
  | 'lobby'
  | 'active'
  | 'completed'
  | 'declined'
  | 'expired'
  | 'cancelled'
  | 'abandoned';
export type RoundStatus = 'scheduled' | 'live' | 'resolved';
export type RoundResultStatus = 'solving' | 'finished' | 'gave_up' | 'timeout';
export type LevelStatus = 'active' | 'retired';
export type LevelSource = 'llm' | 'llm_repaired' | 'engine';
export type PlayContext = 'solo' | 'match';
export type JobKind = 'scheduled' | 'manual' | 'seed';
export type JobStatus = 'pending' | 'running' | 'succeeded' | 'partial' | 'failed' | 'cancelled';
export type GenMode = 'guided' | 'freeform' | 'mixed';
export type RetentionMode = 'none' | 'keep_newest_n' | 'retire_older_than_days';
export type RetentionAction = 'retire' | 'delete';

// ── Players ──────────────────────────────────────────────
export interface ProfileRow {
  id: Uuid;
  username: string;
  display_name: string;
  emoji: string;
  accent: string;
  timezone: string;
  last_seen_at: Timestamp;
  created_at: Timestamp;
}
/** Columns a player may update on their own profile (column-level grant). */
export type ProfileUpdate = Partial<Pick<ProfileRow, 'display_name' | 'emoji' | 'accent' | 'timezone' | 'last_seen_at'>>;

export interface PartnershipRow {
  id: Uuid;
  status: PartnershipStatus;
  invite_code: string | null;
  code_expires_at: Timestamp | null;
  created_by: Uuid;
  created_at: Timestamp;
  paired_at: Timestamp | null;
  ended_at: Timestamp | null;
}

export interface PartnershipMemberRow {
  partnership_id: Uuid;
  user_id: Uuid;
  is_current: boolean;
}

// ── Levels ───────────────────────────────────────────────
export interface LevelPuzzleJson {
  size?: number;
  checkpoints: number[];
  walls: [number, number][];
}

export interface LevelRow {
  id: Uuid;
  code: string;
  size: GridSizeDb;
  difficulty: DifficultyDb;
  puzzle: LevelPuzzleJson;
  solution: number[];
  canonical_hash: string;
  metrics: Record<string, unknown>;
  status: LevelStatus;
  source: LevelSource;
  provider: string | null;
  model: string | null;
  prompt_version: string | null;
  gen_mode: string | null;
  attempts: number | null;
  total_tokens: number | null;
  repairs: unknown[];
  job_run_id: Uuid | null;
  play_count: number;
  created_at: Timestamp;
  retired_at: Timestamp | null;
}

export interface LevelPlayRow {
  user_id: Uuid;
  level_id: Uuid;
  context: PlayContext;
  played_at: Timestamp;
}

// ── Matches ──────────────────────────────────────────────
export interface MatchRow {
  id: Uuid;
  partnership_id: Uuid;
  game_key: string;
  created_by: Uuid;
  opponent_id: Uuid;
  status: MatchStatus;
  grid_size: GridSizeDb;
  difficulty: MatchDifficulty;
  total_rounds: number;
  current_round: number;
  ready: Uuid[];
  score_creator: number;
  score_opponent: number;
  winner_id: Uuid | null;
  invite_expires_at: Timestamp;
  created_at: Timestamp;
  started_at: Timestamp | null;
  ended_at: Timestamp | null;
  updated_at: Timestamp;
}

export interface MatchRoundRow {
  id: Uuid;
  match_id: Uuid;
  round_number: number;
  level_id: Uuid;
  difficulty: DifficultyDb;
  starts_at: Timestamp;
  deadline_at: Timestamp;
  first_finished_at: Timestamp | null;
  status: RoundStatus;
  winner_id: Uuid | null;
  resolved_at: Timestamp | null;
}

export interface RoundResultRow {
  round_id: Uuid;
  user_id: Uuid;
  status: RoundResultStatus;
  finished_at: Timestamp | null;
  time_ms: number | null;
  raw_time_ms: number | null;
  backtracks: number;
  hints_used: number;
  score: number;
}

export interface SoloRunRow {
  id: number;
  user_id: Uuid;
  level_id: Uuid | null;
  time_ms: number;
  backtracks: number;
  hints_used: number;
  created_at: Timestamp;
}

/** public.v_match_summary (security_invoker; RLS of matches/rounds/results applies). */
export interface MatchSummaryRow {
  id: Uuid;
  partnership_id: Uuid;
  game_key: string;
  created_by: Uuid;
  opponent_id: Uuid;
  status: MatchStatus;
  grid_size: GridSizeDb;
  difficulty: MatchDifficulty;
  total_rounds: number;
  current_round: number;
  score_creator: number;
  score_opponent: number;
  winner_id: Uuid | null;
  created_at: Timestamp;
  started_at: Timestamp | null;
  ended_at: Timestamp | null;
  rounds_played: number;
  creator_rounds_won: number;
  opponent_rounds_won: number;
  creator_total_ms: number | null;
  opponent_total_ms: number | null;
  creator_best_ms: number | null;
  opponent_best_ms: number | null;
}

// ── Generation & scheduling ──────────────────────────────
export interface SchedulerConfigRow {
  id: 1;
  frozen: boolean;
  generation_enabled: boolean;
  retention_enabled: boolean;
  gen_mode: GenMode;
  provider_order: string[];
  max_attempts_groq: number;
  max_attempts_nim: number;
  engine_fallback_enabled: boolean;
  min_seconds_between_calls: number;
  groq_daily_token_budget: number;
  /** numeric → PostgREST returns a number */
  budget_stop_ratio: number;
  reasoning_effort: string;
  lock_until: Timestamp | null;
  updated_at: Timestamp;
  updated_by: Uuid | null;
}

export interface GenerationSlotRow {
  id: Uuid;
  /** "HH:MM:SS" */
  local_time: string;
  timezone: string;
  difficulty: DifficultyDb;
  size: GridSizeDb;
  count: number;
  enabled: boolean;
}

export interface JobRunRow {
  id: Uuid;
  kind: JobKind;
  slot_id: Uuid | null;
  /** "YYYY-MM-DD" */
  run_date: string | null;
  size: GridSizeDb;
  difficulty: DifficultyDb;
  requested: number;
  produced: number;
  status: JobStatus;
  attempts: number;
  tokens: number;
  last_error: string | null;
  requested_by: Uuid | null;
  /** free-form resumable state between ticks */
  progress: Record<string, unknown>;
  created_at: Timestamp;
  started_at: Timestamp | null;
  finished_at: Timestamp | null;
}

export interface GenerationAttemptRow {
  id: number;
  job_run_id: Uuid;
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
  level_id: Uuid | null;
  created_at: Timestamp;
}

export interface LlmProviderStateRow {
  provider: string;
  /** "YYYY-MM-DD" (UTC) */
  day: string;
  requests_today: number;
  tokens_today: number;
  cooldown_until: Timestamp | null;
  consecutive_errors: number;
  updated_at: Timestamp;
}

export interface RetentionPolicyRow {
  id: 1;
  mode: RetentionMode;
  keep_n_per_bucket: number;
  max_age_days: number;
  action: RetentionAction;
  purge_retired_after_days: number | null;
  last_run_at: Timestamp | null;
}

export interface AdminAuditLogRow {
  id: number;
  admin_id: Uuid;
  action: string;
  details: Record<string, unknown> | null;
  created_at: Timestamp;
}

// ── RPC results ──────────────────────────────────────────
export interface CreatePartnerInviteResult {
  partnership_id: Uuid;
  code: string;
  expires_at: Timestamp;
}
export interface PeekPartnerInviteResult {
  valid: boolean;
  expires_at: Timestamp | null;
  inviter: { id: Uuid; username: string; display_name: string; emoji: string };
}
export interface AcceptPartnerInviteResult {
  partnership_id: Uuid;
  partner_id: Uuid;
}
export interface SetReadyResult {
  status: MatchStatus;
  current_round: number;
  ready: Uuid[];
  both_ready: boolean;
}
export interface PickLevelResult {
  level_id: Uuid | null;
  difficulty: DifficultyDb | null;
  reason: 'unseen' | 'reused' | 'other_difficulty' | 'none';
}
export type StartRoundResult = MatchRoundRow & {
  created: boolean;
  pick_reason?: PickLevelResult['reason'] | 'explicit';
};
export interface RoundSummary {
  round: MatchRoundRow;
  results: RoundResultRow[];
  match: Pick<
    MatchRow,
    'id' | 'status' | 'current_round' | 'total_rounds' | 'score_creator' | 'score_opponent' | 'winner_id'
  >;
}
export type ResolveRoundResult =
  | ({ resolved: true; already: boolean } & RoundSummary)
  | { resolved: false; round_id: Uuid };
export interface RecordFinishResult {
  status: RoundResultStatus;
  time_ms: number | null;
  raw_time_ms: number | null;
  hints_used: number;
  finished_at: Timestamp | null;
  already: boolean;
  round_resolved: boolean;
  summary?: ResolveRoundResult | null;
}
export interface RecordGiveUpResult {
  status: RoundResultStatus;
  already: boolean;
  round_resolved: boolean;
  summary?: ResolveRoundResult | null;
}
export interface HousekeepingResult {
  invites_deleted: number;
  match_invites_expired: number;
  rounds_resolved: number;
  matches_abandoned: number;
  raw_responses_purged: number;
}
