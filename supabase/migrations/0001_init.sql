-- tincan 0001: core schema (players, partnerships, levels, matches, solo runs)
-- Follows PLAN.md §9. Safe to run once on a fresh Supabase project; re-running is mostly a no-op.
-- Note: profiles.username is plain `text` + a lowercase-only check (instead of citext). The check
-- forces lowercase, so citext adds nothing, and citext's `~` would make the check case-insensitive.

-- ── Players ──────────────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null check (char_length(display_name) between 1 and 30),
  emoji text not null default '🌙' check (char_length(emoji) between 1 and 16),
  accent text not null default 'rose' check (char_length(accent) between 1 and 24),
  timezone text not null default 'UTC' check (char_length(timezone) between 1 and 64),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);  -- created by trigger on auth.users (not for admins)

create table if not exists public.partnerships (
  id uuid primary key default gen_random_uuid(),
  status text not null check (status in ('pending','active','ended')),
  invite_code text unique,
  code_expires_at timestamptz,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  paired_at timestamptz,
  ended_at timestamptz
);
create index if not exists partnerships_created_by on public.partnerships(created_by, status);

create table if not exists public.partnership_members (
  partnership_id uuid not null references public.partnerships(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  is_current boolean not null default true,
  primary key (partnership_id, user_id)
);
create unique index if not exists one_current_partnership
  on public.partnership_members(user_id) where is_current;
create index if not exists partnership_members_user on public.partnership_members(user_id);

-- ── Levels ───────────────────────────────────────────────
create table if not exists public.levels (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,                      -- "M7-0042"
  size smallint not null check (size in (6,7)),
  difficulty text not null check (difficulty in ('easy','medium','hard')),
  puzzle jsonb not null,                          -- {size, checkpoints, walls}
  solution smallint[] not null,
  canonical_hash text unique not null,
  metrics jsonb not null,
  status text not null default 'active' check (status in ('active','retired')),
  source text not null check (source in ('llm','llm_repaired','engine')),
  provider text, model text, prompt_version text, gen_mode text,
  attempts smallint, total_tokens integer,
  repairs jsonb not null default '[]',
  job_run_id uuid,
  play_count integer not null default 0,
  created_at timestamptz not null default now(),
  retired_at timestamptz
);
create index if not exists levels_pick on public.levels(size, difficulty, status, created_at desc);

create table if not exists public.level_plays (
  user_id uuid not null references public.profiles(id) on delete cascade,
  level_id uuid not null references public.levels(id) on delete cascade,
  context text not null check (context in ('solo','match')),
  played_at timestamptz not null default now(),
  primary key (user_id, level_id)
);
create index if not exists level_plays_level on public.level_plays(level_id);

-- ── Matches ──────────────────────────────────────────────
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  partnership_id uuid not null references public.partnerships(id),
  game_key text not null default 'path',
  created_by uuid not null references public.profiles(id),
  opponent_id uuid not null references public.profiles(id),
  status text not null check (status in ('invited','lobby','active','completed','declined','expired','cancelled','abandoned')),
  grid_size smallint not null check (grid_size in (6,7)),
  difficulty text not null check (difficulty in ('easy','medium','hard','mix')),
  total_rounds smallint not null check (total_rounds between 2 and 99),
  current_round smallint not null default 0,
  ready uuid[] not null default '{}',
  score_creator integer not null default 0,
  score_opponent integer not null default 0,
  winner_id uuid references public.profiles(id),
  invite_expires_at timestamptz not null default (now() + interval '15 minutes'),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz,
  updated_at timestamptz not null default now(),
  check (created_by <> opponent_id)
);
create unique index if not exists one_live_match
  on public.matches(partnership_id) where status in ('invited','lobby','active');
create index if not exists matches_partnership on public.matches(partnership_id, created_at desc);
create index if not exists matches_created_by on public.matches(created_by);
create index if not exists matches_opponent on public.matches(opponent_id);

create table if not exists public.match_rounds (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  round_number smallint not null,
  level_id uuid not null references public.levels(id) on delete restrict,  -- never delete referenced levels
  difficulty text not null check (difficulty in ('easy','medium','hard')), -- resolved (mix → concrete)
  starts_at timestamptz not null,
  deadline_at timestamptz not null,
  first_finished_at timestamptz,
  status text not null check (status in ('scheduled','live','resolved')),
  winner_id uuid references public.profiles(id),
  resolved_at timestamptz,
  unique (match_id, round_number)
);
create index if not exists match_rounds_live on public.match_rounds(deadline_at) where status <> 'resolved';
create index if not exists match_rounds_level on public.match_rounds(level_id);

create table if not exists public.round_results (
  round_id uuid not null references public.match_rounds(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  status text not null check (status in ('solving','finished','gave_up','timeout')),
  finished_at timestamptz,
  time_ms integer,
  raw_time_ms integer,
  backtracks integer not null default 0,
  hints_used smallint not null default 0,
  score integer not null default 0,
  primary key (round_id, user_id)
);

create table if not exists public.solo_runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  level_id uuid references public.levels(id) on delete set null,
  time_ms integer not null check (time_ms >= 0),
  backtracks integer not null check (backtracks >= 0),
  hints_used smallint not null check (hints_used >= 0),
  created_at timestamptz not null default now()
);
create index if not exists solo_runs_user on public.solo_runs(user_id, created_at desc);

-- ── updated_at on matches ────────────────────────────────
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists matches_touch_updated_at on public.matches;
create trigger matches_touch_updated_at
  before update on public.matches
  for each row execute function public.touch_updated_at();

-- ── Profile creation on sign-up ──────────────────────────
-- Players sign up with raw_user_meta_data { username, display_name }. Admins have
-- raw_app_meta_data.role = 'admin' and never get a profile. Users without a username in their
-- metadata (e.g. created by hand in the dashboard) are skipped rather than failing the insert.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text;
  v_display  text;
begin
  if coalesce(new.raw_app_meta_data ->> 'role', '') = 'admin' then
    return new;
  end if;

  v_username := lower(btrim(coalesce(new.raw_user_meta_data ->> 'username', '')));
  if v_username = '' then
    return new;
  end if;

  v_display := left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''), v_username), 30);

  insert into public.profiles (id, username, display_name, emoji, timezone)
  values (
    new.id,
    v_username,
    v_display,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'emoji'), ''), '🌙'),
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'timezone'), ''), 'UTC')
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.touch_updated_at() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
