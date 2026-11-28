-- tincan 0003: helper functions, row-level security, grants, realtime (PLAN.md §8.3, §9)
--
-- Model: players READ through RLS; every write except "update my own profile" and
-- "insert my own solo_runs / level_plays" goes through security-definer RPCs (0004) or the
-- service-role key in route handlers. Admin = auth.jwt()->'app_metadata'->>'role' = 'admin'.

-- ── Helper functions ─────────────────────────────────────
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

create or replace function public.my_partnership_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select pm.partnership_id
  from public.partnership_members pm
  where pm.user_id = auth.uid() and pm.is_current
  limit 1;
$$;

create or replace function public.my_partner_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select other.user_id
  from public.partnership_members me
  join public.partnership_members other
    on other.partnership_id = me.partnership_id and other.user_id <> me.user_id
  where me.user_id = auth.uid() and me.is_current
  limit 1;
$$;

-- every partnership (current or past) the caller is a member of
create or replace function public.my_partnership_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select pm.partnership_id from public.partnership_members pm where pm.user_id = auth.uid();
$$;

-- true if the caller and p_user_id are (or were) in the same partnership
create or replace function public.shares_partnership_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.partnership_members me
    join public.partnership_members other on other.partnership_id = me.partnership_id
    where me.user_id = auth.uid() and other.user_id = p_user_id
  );
$$;

create or replace function public.is_match_member(p_match_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.matches m
    where m.id = p_match_id and auth.uid() in (m.created_by, m.opponent_id)
  );
$$;

create or replace function public.is_round_member(p_round_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.match_rounds r
    join public.matches m on m.id = r.match_id
    where r.id = p_round_id and auth.uid() in (m.created_by, m.opponent_id)
  );
$$;

-- Realtime Authorization: private channels `match:{matchId}` and `couple:{partnershipId}`
create or replace function public.can_access_realtime_topic(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_kind text := split_part(coalesce(p_topic, ''), ':', 1);
  v_id   uuid;
begin
  if auth.uid() is null then
    return false;
  end if;
  begin
    v_id := split_part(p_topic, ':', 2)::uuid;
  exception when others then
    return false;
  end;
  if v_kind = 'match' then
    return public.is_match_member(v_id);
  elsif v_kind = 'couple' then
    return coalesce(v_id = public.my_partnership_id(), false);
  end if;
  return false;
end;
$$;

-- helpers are needed by RLS policies, which run as the caller
revoke all on function public.is_admin() from public;
revoke all on function public.my_partnership_id() from public;
revoke all on function public.my_partner_id() from public;
revoke all on function public.my_partnership_ids() from public;
revoke all on function public.shares_partnership_with(uuid) from public;
revoke all on function public.is_match_member(uuid) from public;
revoke all on function public.is_round_member(uuid) from public;
revoke all on function public.can_access_realtime_topic(text) from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;
grant execute on function public.my_partnership_id() to authenticated, service_role;
grant execute on function public.my_partner_id() to authenticated, service_role;
grant execute on function public.my_partnership_ids() to authenticated, service_role;
grant execute on function public.shares_partnership_with(uuid) to authenticated, service_role;
grant execute on function public.is_match_member(uuid) to authenticated, service_role;
grant execute on function public.is_round_member(uuid) to authenticated, service_role;
grant execute on function public.can_access_realtime_topic(text) to authenticated, service_role;
revoke execute on function public.my_partnership_id() from anon;
revoke execute on function public.my_partner_id() from anon;
revoke execute on function public.my_partnership_ids() from anon;
revoke execute on function public.shares_partnership_with(uuid) from anon;
revoke execute on function public.is_match_member(uuid) from anon;
revoke execute on function public.is_round_member(uuid) from anon;
revoke execute on function public.can_access_realtime_topic(text) from anon;

-- ── Enable RLS everywhere ────────────────────────────────
alter table public.profiles             enable row level security;
alter table public.partnerships         enable row level security;
alter table public.partnership_members  enable row level security;
alter table public.levels               enable row level security;
alter table public.level_plays          enable row level security;
alter table public.matches              enable row level security;
alter table public.match_rounds         enable row level security;
alter table public.round_results        enable row level security;
alter table public.solo_runs            enable row level security;
alter table public.scheduler_config     enable row level security;
alter table public.generation_slots     enable row level security;
alter table public.job_runs             enable row level security;
alter table public.generation_attempts  enable row level security;
alter table public.llm_provider_state   enable row level security;
alter table public.retention_policy     enable row level security;
alter table public.admin_audit_log      enable row level security;

-- ── Table privileges (RLS still applies on top) ──────────
-- anon: nothing. authenticated: SELECT everywhere (RLS filters), plus narrow write grants.
revoke all on all tables in schema public from anon;
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from authenticated;
grant select on all tables in schema public to authenticated;

grant update (display_name, emoji, accent, timezone, last_seen_at) on public.profiles to authenticated;
grant insert on public.solo_runs to authenticated;
grant insert, update on public.level_plays to authenticated;
-- admin-only writes (RLS restricts them to is_admin())
grant update on public.levels to authenticated;
grant update on public.scheduler_config to authenticated;
grant update on public.retention_policy to authenticated;
grant insert, update, delete on public.generation_slots to authenticated;
grant insert on public.admin_audit_log to authenticated;

grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- ── Policies ─────────────────────────────────────────────
-- profiles: read self + current/past partner; update own row (column grants limit fields)
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or (select public.is_admin())
    or public.shares_partnership_with(id)
  );

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- partnerships: own (pending invites I created + current and past memberships)
drop policy if exists partnerships_select on public.partnerships;
create policy partnerships_select on public.partnerships
  for select to authenticated
  using (
    created_by = (select auth.uid())
    or id in (select public.my_partnership_ids())
    or (select public.is_admin())
  );

drop policy if exists partnership_members_select on public.partnership_members;
create policy partnership_members_select on public.partnership_members
  for select to authenticated
  using (
    partnership_id in (select public.my_partnership_ids())
    or (select public.is_admin())
  );

-- levels: NO player access. Admin read + update.
drop policy if exists levels_admin_select on public.levels;
create policy levels_admin_select on public.levels
  for select to authenticated
  using ((select public.is_admin()));

drop policy if exists levels_admin_update on public.levels;
create policy levels_admin_update on public.levels
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- level_plays / solo_runs: read + insert own
drop policy if exists level_plays_select on public.level_plays;
create policy level_plays_select on public.level_plays
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists level_plays_insert on public.level_plays;
create policy level_plays_insert on public.level_plays
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists level_plays_update on public.level_plays;
create policy level_plays_update on public.level_plays
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists solo_runs_select on public.solo_runs;
create policy solo_runs_select on public.solo_runs
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists solo_runs_insert on public.solo_runs;
create policy solo_runs_insert on public.solo_runs
  for insert to authenticated
  with check (user_id = (select auth.uid()));

-- matches / rounds / results: members of the match read
drop policy if exists matches_select on public.matches;
create policy matches_select on public.matches
  for select to authenticated
  using (
    (select auth.uid()) in (created_by, opponent_id)
    or (select public.is_admin())
  );

drop policy if exists match_rounds_select on public.match_rounds;
create policy match_rounds_select on public.match_rounds
  for select to authenticated
  using (public.is_match_member(match_id) or (select public.is_admin()));

drop policy if exists round_results_select on public.round_results;
create policy round_results_select on public.round_results
  for select to authenticated
  using (public.is_round_member(round_id) or (select public.is_admin()));

-- scheduler_config / retention_policy: admin read + update
drop policy if exists scheduler_config_admin_select on public.scheduler_config;
create policy scheduler_config_admin_select on public.scheduler_config
  for select to authenticated using ((select public.is_admin()));
drop policy if exists scheduler_config_admin_update on public.scheduler_config;
create policy scheduler_config_admin_update on public.scheduler_config
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists retention_policy_admin_select on public.retention_policy;
create policy retention_policy_admin_select on public.retention_policy
  for select to authenticated using ((select public.is_admin()));
drop policy if exists retention_policy_admin_update on public.retention_policy;
create policy retention_policy_admin_update on public.retention_policy
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- generation_slots: admin full CRUD
drop policy if exists generation_slots_admin_all on public.generation_slots;
create policy generation_slots_admin_all on public.generation_slots
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- read-only for admin
drop policy if exists job_runs_admin_select on public.job_runs;
create policy job_runs_admin_select on public.job_runs
  for select to authenticated using ((select public.is_admin()));

drop policy if exists generation_attempts_admin_select on public.generation_attempts;
create policy generation_attempts_admin_select on public.generation_attempts
  for select to authenticated using ((select public.is_admin()));

drop policy if exists llm_provider_state_admin_select on public.llm_provider_state;
create policy llm_provider_state_admin_select on public.llm_provider_state
  for select to authenticated using ((select public.is_admin()));

drop policy if exists admin_audit_log_admin_select on public.admin_audit_log;
create policy admin_audit_log_admin_select on public.admin_audit_log
  for select to authenticated using ((select public.is_admin()));

drop policy if exists admin_audit_log_admin_insert on public.admin_audit_log;
create policy admin_audit_log_admin_insert on public.admin_audit_log
  for insert to authenticated
  with check ((select public.is_admin()) and admin_id = (select auth.uid()));

-- ── Realtime: Postgres Changes publication ───────────────
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['matches','match_rounds','round_results','profiles','partnerships'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;

-- ── Realtime Authorization (private Broadcast / Presence channels) ──
-- Clients must join with { config: { private: true } } on topics `match:{id}` / `couple:{id}`.
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists tincan_realtime_read on realtime.messages';
    execute $p$
      create policy tincan_realtime_read on realtime.messages
        for select to authenticated
        using (
          realtime.messages.extension in ('broadcast', 'presence')
          and public.can_access_realtime_topic((select realtime.topic()))
        )
    $p$;
    execute 'drop policy if exists tincan_realtime_write on realtime.messages';
    execute $p$
      create policy tincan_realtime_write on realtime.messages
        for insert to authenticated
        with check (
          realtime.messages.extension in ('broadcast', 'presence')
          and public.can_access_realtime_topic((select realtime.topic()))
        )
    $p$;
  end if;
end;
$$;
