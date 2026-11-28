-- tincan 0002: level generation, scheduling, retention, admin audit (PLAN.md §6, §7, §9)

create table if not exists public.scheduler_config (            -- singleton (id = 1)
  id smallint primary key default 1 check (id = 1),
  frozen boolean not null default false,                         -- "pause all": no generation, no retention
  generation_enabled boolean not null default true,
  retention_enabled boolean not null default false,
  gen_mode text not null default 'guided' check (gen_mode in ('guided','freeform','mixed')),
  provider_order text[] not null default '{groq,nim}',
  max_attempts_groq smallint not null default 3,
  max_attempts_nim smallint not null default 2,
  engine_fallback_enabled boolean not null default false,
  min_seconds_between_calls integer not null default 75,
  groq_daily_token_budget integer not null default 200000,
  budget_stop_ratio numeric not null default 0.85,
  reasoning_effort text not null default 'medium',
  lock_until timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table if not exists public.generation_slots (
  id uuid primary key default gen_random_uuid(),
  local_time time not null,
  timezone text not null default 'UTC',
  difficulty text not null check (difficulty in ('easy','medium','hard')),
  size smallint not null check (size in (6,7)),
  count smallint not null default 1 check (count between 1 and 20),
  enabled boolean not null default true
);

create table if not exists public.job_runs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('scheduled','manual','seed')),
  slot_id uuid references public.generation_slots(id) on delete set null,
  run_date date,                                                  -- for scheduled idempotency
  size smallint not null check (size in (6,7)),
  difficulty text not null check (difficulty in ('easy','medium','hard')),
  requested integer not null check (requested >= 0),
  produced integer not null default 0,
  status text not null check (status in ('pending','running','succeeded','partial','failed','cancelled')),
  attempts integer not null default 0,
  tokens integer not null default 0,
  last_error text,
  requested_by uuid,
  progress jsonb not null default '{}',                           -- resumable state between ticks
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  unique (slot_id, run_date)
);
create index if not exists job_runs_queue on public.job_runs(status, kind, created_at);

create table if not exists public.generation_attempts (
  id bigint generated always as identity primary key,
  job_run_id uuid not null references public.job_runs(id) on delete cascade,
  attempt_no smallint not null,
  provider text not null,
  model text not null,
  prompt_version text not null,
  gen_mode text not null,
  prompt_tokens integer,
  completion_tokens integer,
  reasoning_tokens integer,
  latency_ms integer,
  outcome text not null,
  error_detail text,
  raw_response text,                                              -- truncated, purged after 30d
  level_id uuid references public.levels(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists generation_attempts_job on public.generation_attempts(job_run_id, attempt_no);
create index if not exists generation_attempts_created on public.generation_attempts(created_at);

-- levels.job_run_id → job_runs (added here because job_runs is defined after levels)
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'levels_job_run_id_fkey' and conrelid = 'public.levels'::regclass
  ) then
    alter table public.levels
      add constraint levels_job_run_id_fkey foreign key (job_run_id)
      references public.job_runs(id) on delete set null;
  end if;
end;
$$;

create table if not exists public.llm_provider_state (
  provider text primary key,                                      -- 'groq' | 'nim'
  day date not null default current_date,
  requests_today integer not null default 0,
  tokens_today integer not null default 0,
  cooldown_until timestamptz,
  consecutive_errors smallint not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.retention_policy (             -- singleton
  id smallint primary key default 1 check (id = 1),
  mode text not null default 'none' check (mode in ('none','keep_newest_n','retire_older_than_days')),
  keep_n_per_bucket integer not null default 200,
  max_age_days integer not null default 90,
  action text not null default 'retire' check (action in ('retire','delete')),
  purge_retired_after_days integer,
  last_run_at timestamptz
);

create table if not exists public.admin_audit_log (
  id bigint generated always as identity primary key,
  admin_id uuid not null,
  action text not null,
  details jsonb,
  created_at timestamptz not null default now()
);
create index if not exists admin_audit_log_created on public.admin_audit_log(created_at desc);

-- ── Seed rows ────────────────────────────────────────────
insert into public.scheduler_config (id) values (1) on conflict (id) do nothing;
insert into public.retention_policy (id) values (1) on conflict (id) do nothing;
insert into public.llm_provider_state (provider) values ('groq'), ('nim') on conflict (provider) do nothing;

-- 15 default slots, one level each, every 96 minutes starting 00:20 UTC:
-- 00:20 01:56 03:32 05:08 06:44 08:20 09:56 11:32 13:08 14:44 16:20 17:56 19:32 21:08 22:44
-- difficulty cycles easy → medium → hard (5 each); size alternates 6, 7, 6, 7 …
-- Only seeded when the table is empty, so admin edits are never overwritten.
insert into public.generation_slots (local_time, timezone, difficulty, size, count, enabled)
select
  (time '00:20' + i * interval '96 minutes')::time,
  'UTC',
  (array['easy','medium','hard'])[(i % 3) + 1],
  case when i % 2 = 0 then 6 else 7 end,
  1,
  true
from generate_series(0, 14) as g(i)
where not exists (select 1 from public.generation_slots);
