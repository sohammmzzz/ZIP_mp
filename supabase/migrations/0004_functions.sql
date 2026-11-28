-- tincan 0004: RPCs (partnering, matches, rounds, scheduler, utilities) + v_match_summary
--
-- Errors are raised as `raise exception '<code>'` (SQLSTATE P0001) with a short snake_case code
-- in the message; route handlers map codes to friendly text (src/lib/db/rpc-errors.ts).
--
-- Who can call:
--   authenticated: create_partner_invite, accept_partner_invite, peek_partner_invite, unpair,
--                  create_match, respond_match, cancel_match, set_ready, record_give_up
--   anon + authenticated: server_time, username_available, peek_partner_invite
--   service_role only: pick_level, start_round, record_finish, record_hint, resolve_round,
--                  run_housekeeping, try_scheduler_lock, release_scheduler_lock, bump_provider_usage

-- ═════════════════════════════════════════════════════════
-- Utilities
-- ═════════════════════════════════════════════════════════
create or replace function public.server_time()
returns timestamptz
language sql
volatile
set search_path = ''
as $$
  select clock_timestamp();
$$;

create or replace function public.username_available(name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select lower(btrim(coalesce(name, ''))) ~ '^[a-z0-9_]{3,20}$'
     and not exists (select 1 from public.profiles p where p.username = lower(btrim(name)));
$$;

-- unambiguous alphabet: no 0/O, 1/I/L
create or replace function public._gen_invite_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text := '';
begin
  for i in 1..6 loop
    v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
  end loop;
  return v_code;
end;
$$;

create or replace function public._normalize_invite_code(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

-- ═════════════════════════════════════════════════════════
-- Partnering
-- ═════════════════════════════════════════════════════════

-- Returns your pending invite, creating one if needed (or refreshing an expired one).
-- → { partnership_id, code, expires_at }
create or replace function public.create_partner_invite()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_p   public.partnerships%rowtype;
  v_code text;
  v_tries int := 0;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'no_profile';
  end if;
  if exists (select 1 from public.partnership_members where user_id = v_uid and is_current) then
    raise exception 'already_paired';
  end if;

  -- serialize per user so double-taps don't create two invites
  perform pg_advisory_xact_lock(hashtextextended('tincan_invite:' || v_uid::text, 0));

  select * into v_p
  from public.partnerships
  where created_by = v_uid and status = 'pending'
  order by created_at desc
  limit 1
  for update;

  if found and v_p.invite_code is not null and v_p.code_expires_at > now() then
    return jsonb_build_object('partnership_id', v_p.id, 'code', v_p.invite_code, 'expires_at', v_p.code_expires_at);
  end if;

  loop
    v_tries := v_tries + 1;
    v_code := public._gen_invite_code();
    begin
      if v_p.id is not null then
        update public.partnerships
          set invite_code = v_code, code_expires_at = now() + interval '7 days'
          where id = v_p.id
          returning * into v_p;
      else
        insert into public.partnerships (status, invite_code, code_expires_at, created_by)
          values ('pending', v_code, now() + interval '7 days', v_uid)
          returning * into v_p;
      end if;
      exit;
    exception when unique_violation then
      if v_tries >= 10 then raise exception 'invite_code_collision'; end if;
    end;
  end loop;

  -- one pending invite per user: drop any stragglers
  delete from public.partnerships
    where created_by = v_uid and status = 'pending' and id <> v_p.id;

  return jsonb_build_object('partnership_id', v_p.id, 'code', v_p.invite_code, 'expires_at', v_p.code_expires_at);
end;
$$;

-- Preview who an invite is from (for /join/CODE). → { status, expires_at, inviter{...} } or null
create or replace function public.peek_partner_invite(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'valid', (p.status = 'pending' and p.code_expires_at > now()),
           'expires_at', p.code_expires_at,
           'inviter', jsonb_build_object(
             'id', pr.id, 'username', pr.username, 'display_name', pr.display_name, 'emoji', pr.emoji
           )
         )
  from public.partnerships p
  join public.profiles pr on pr.id = p.created_by
  where p.invite_code = public._normalize_invite_code(p_code)
  limit 1;
$$;

-- Accept an invite atomically. → { partnership_id, partner_id }
create or replace function public.accept_partner_invite(p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_code text := public._normalize_invite_code(p_code);
  v_p    public.partnerships%rowtype;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'no_profile';
  end if;
  if length(v_code) <> 6 then raise exception 'invalid_code'; end if;

  select * into v_p from public.partnerships where invite_code = v_code for update;
  if not found or v_p.status <> 'pending' then raise exception 'invalid_code'; end if;
  if v_p.code_expires_at is null or v_p.code_expires_at <= now() then raise exception 'code_expired'; end if;
  if v_p.created_by = v_uid then raise exception 'own_code'; end if;
  if exists (select 1 from public.partnership_members where user_id = v_uid and is_current) then
    raise exception 'already_paired';
  end if;
  if exists (select 1 from public.partnership_members where user_id = v_p.created_by and is_current) then
    raise exception 'inviter_already_paired';
  end if;

  begin
    insert into public.partnership_members (partnership_id, user_id, is_current)
      values (v_p.id, v_p.created_by, true), (v_p.id, v_uid, true);
  exception when unique_violation then
    raise exception 'already_paired';
  end;

  update public.partnerships
    set status = 'active', paired_at = now(), invite_code = null, code_expires_at = null
    where id = v_p.id;

  -- neither person keeps another pending invite
  delete from public.partnerships
    where status = 'pending' and created_by in (v_uid, v_p.created_by) and id <> v_p.id;

  return jsonb_build_object('partnership_id', v_p.id, 'partner_id', v_p.created_by);
end;
$$;

-- End the current partnership (history stays). Live matches are cancelled.
create or replace function public.unpair()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_pid uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select partnership_id into v_pid
  from public.partnership_members
  where user_id = v_uid and is_current
  for update;
  if v_pid is null then raise exception 'not_paired'; end if;

  perform 1 from public.partnerships where id = v_pid for update;

  update public.matches
    set status = case when status = 'active' then 'abandoned' else 'cancelled' end,
        ended_at = now(), ready = '{}'
    where partnership_id = v_pid and status in ('invited','lobby','active');

  update public.partnership_members set is_current = false where partnership_id = v_pid;
  update public.partnerships set status = 'ended', ended_at = now() where id = v_pid;
end;
$$;

-- ═════════════════════════════════════════════════════════
-- Matches (lobby)
-- ═════════════════════════════════════════════════════════

-- → match id. Opponent is your current partner.
create or replace function public.create_match(p_grid_size integer, p_difficulty text, p_total_rounds integer)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_pid uuid;
  v_partner uuid;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_grid_size not in (6, 7) then raise exception 'invalid_grid_size'; end if;
  if p_difficulty not in ('easy','medium','hard','mix') then raise exception 'invalid_difficulty'; end if;
  if p_total_rounds is null or p_total_rounds < 2 or p_total_rounds > 99 then raise exception 'invalid_rounds'; end if;

  select me.partnership_id, other.user_id into v_pid, v_partner
  from public.partnership_members me
  join public.partnership_members other
    on other.partnership_id = me.partnership_id and other.user_id <> me.user_id
  join public.partnerships p on p.id = me.partnership_id and p.status = 'active'
  where me.user_id = v_uid and me.is_current
  limit 1;
  if v_pid is null then raise exception 'not_paired'; end if;

  -- lazily expire a stale invite so it doesn't block the unique "one live match" index
  update public.matches
    set status = 'expired', ended_at = now()
    where partnership_id = v_pid and status = 'invited' and invite_expires_at <= now();

  begin
    insert into public.matches (partnership_id, created_by, opponent_id, status, grid_size, difficulty, total_rounds)
      values (v_pid, v_uid, v_partner, 'invited', p_grid_size, p_difficulty, p_total_rounds)
      returning id into v_id;
  exception when unique_violation then
    raise exception 'match_in_progress';
  end;
  return v_id;
end;
$$;

-- Opponent accepts (→ 'lobby') or declines (→ 'declined'). Returns the new status
-- ('expired' if the invite ran out).
create or replace function public.respond_match(p_match_id uuid, p_accept boolean)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  m public.matches%rowtype;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into m from public.matches where id = p_match_id for update;
  if not found or v_uid not in (m.created_by, m.opponent_id) then raise exception 'match_not_found'; end if;
  if v_uid <> m.opponent_id then raise exception 'not_invitee'; end if;
  if m.status <> 'invited' then raise exception 'match_not_invited'; end if;

  if m.invite_expires_at <= now() then
    update public.matches set status = 'expired', ended_at = now() where id = m.id;
    return 'expired';
  end if;

  if coalesce(p_accept, false) then
    update public.matches set status = 'lobby' where id = m.id;
    return 'lobby';
  else
    update public.matches set status = 'declined', ended_at = now() where id = m.id;
    return 'declined';
  end if;
end;
$$;

-- Either member leaves: invited/lobby → 'cancelled', active → 'abandoned'. Returns new status.
create or replace function public.cancel_match(p_match_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  m public.matches%rowtype;
  v_status text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into m from public.matches where id = p_match_id for update;
  if not found or v_uid not in (m.created_by, m.opponent_id) then raise exception 'match_not_found'; end if;
  if m.status not in ('invited','lobby','active') then
    return m.status;
  end if;
  v_status := case when m.status = 'active' then 'abandoned' else 'cancelled' end;
  update public.matches set status = v_status, ended_at = now(), ready = '{}' where id = m.id;
  return v_status;
end;
$$;

-- Mark the caller ready (lobby, or between rounds once the current round is resolved).
-- → { status, current_round, ready[], both_ready }. When both_ready, the route handler calls
-- start_round (service role); start_round is idempotent, so a double call is harmless.
create or replace function public.set_ready(p_match_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  m public.matches%rowtype;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into m from public.matches where id = p_match_id for update;
  if not found or v_uid not in (m.created_by, m.opponent_id) then raise exception 'match_not_found'; end if;

  if m.status = 'lobby' then
    null;
  elsif m.status = 'active' then
    if m.current_round >= m.total_rounds then raise exception 'match_over'; end if;
    if exists (
      select 1 from public.match_rounds
      where match_id = m.id and round_number = m.current_round and status <> 'resolved'
    ) then
      raise exception 'round_in_progress';
    end if;
  else
    raise exception 'match_not_active';
  end if;

  if not (v_uid = any(m.ready)) then
    update public.matches set ready = array_append(ready, v_uid) where id = m.id returning * into m;
  end if;

  return jsonb_build_object(
    'status', m.status,
    'current_round', m.current_round,
    'ready', to_jsonb(m.ready),
    'both_ready', (m.created_by = any(m.ready) and m.opponent_id = any(m.ready))
  );
end;
$$;

-- ═════════════════════════════════════════════════════════
-- Rounds (service role only — called by route handlers)
-- ═════════════════════════════════════════════════════════

-- Choose a level for a race round. → { level_id, difficulty, reason } (level_id null if none)
-- reason: 'unseen' | 'reused' (least recently played by either partner) | 'other_difficulty'
-- Order: same difficulty first; levels not already used in this match first; unseen by both
-- partners first (newest first with a few days of random jitter); then least recently played.
create or replace function public.pick_level(
  p_partnership_id uuid,
  p_size integer,
  p_difficulty text,
  p_exclude uuid[] default '{}'
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_members uuid[];
  v_exclude uuid[] := coalesce(p_exclude, '{}');
  v_rank int := coalesce(array_position(array['easy','medium','hard'], p_difficulty), 2);
  v_id uuid;
  v_diff text;
  v_last timestamptz;
begin
  select coalesce(array_agg(pm.user_id), '{}') into v_members
  from public.partnership_members pm
  where pm.partnership_id = p_partnership_id;

  select l.id, l.difficulty, x.last_played
    into v_id, v_diff, v_last
  from public.levels l
  left join lateral (
    select max(lp.played_at) as last_played
    from public.level_plays lp
    where lp.level_id = l.id and lp.user_id = any(v_members)
  ) x on true
  where l.status = 'active' and l.size = p_size
  order by
    abs(array_position(array['easy','medium','hard'], l.difficulty) - v_rank),
    (l.id = any(v_exclude)),
    (x.last_played is not null),
    x.last_played asc nulls first,
    extract(epoch from l.created_at) + random() * 259200 desc
  limit 1;

  if v_id is null then
    return jsonb_build_object('level_id', null, 'difficulty', null, 'reason', 'none');
  end if;

  return jsonb_build_object(
    'level_id', v_id,
    'difficulty', v_diff,
    'reason', case
      when v_diff <> p_difficulty then 'other_difficulty'
      when v_last is not null or v_id = any(v_exclude) then 'reused'
      else 'unseen'
    end
  );
end;
$$;

-- Start round N of a match (default: current_round + 1). Idempotent: if round N already exists it
-- is returned unchanged. If p_level_id is null, pick_level runs (mix → random difficulty).
-- starts_at = clock_timestamp() + countdown; deadline = starts_at + time cap.
-- Records level_plays for both players and bumps levels.play_count.
-- → match_rounds row as jsonb (+ pick_reason, created)
create or replace function public.start_round(
  p_match_id uuid,
  p_round_number integer default null,
  p_level_id uuid default null,
  p_countdown_ms integer default 3000,
  p_time_cap_seconds integer default 600
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  m public.matches%rowtype;
  r public.match_rounds%rowtype;
  v_n int;
  v_diff text;
  v_level uuid;
  v_pick jsonb;
  v_reason text := 'explicit';
  v_starts timestamptz;
  v_used uuid[];
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then raise exception 'match_not_found'; end if;

  v_n := coalesce(p_round_number, m.current_round + 1);

  select * into r from public.match_rounds where match_id = m.id and round_number = v_n;
  if found then
    return to_jsonb(r) || jsonb_build_object('created', false);
  end if;

  if m.status not in ('lobby','active') then raise exception 'match_not_active'; end if;
  if v_n <> m.current_round + 1 then raise exception 'wrong_round'; end if;
  if v_n > m.total_rounds then raise exception 'match_over'; end if;
  if m.current_round > 0 and exists (
    select 1 from public.match_rounds
    where match_id = m.id and round_number = m.current_round and status <> 'resolved'
  ) then
    raise exception 'round_in_progress';
  end if;

  if p_level_id is null then
    v_diff := case
      when m.difficulty = 'mix' then (array['easy','medium','hard'])[1 + floor(random() * 3)::int]
      else m.difficulty
    end;
    select coalesce(array_agg(mr.level_id), '{}') into v_used
      from public.match_rounds mr where mr.match_id = m.id;
    v_pick := public.pick_level(m.partnership_id, m.grid_size, v_diff, v_used);
    v_level := nullif(v_pick ->> 'level_id', '')::uuid;
    if v_level is null then raise exception 'no_level_available'; end if;
    v_diff := v_pick ->> 'difficulty';
    v_reason := v_pick ->> 'reason';
  else
    select l.id, l.difficulty into v_level, v_diff
      from public.levels l where l.id = p_level_id and l.size = m.grid_size;
    if v_level is null then raise exception 'level_not_found'; end if;
  end if;

  v_starts := clock_timestamp() + greatest(coalesce(p_countdown_ms, 3000), 0) * interval '1 millisecond';

  insert into public.match_rounds (match_id, round_number, level_id, difficulty, starts_at, deadline_at, status)
    values (
      m.id, v_n, v_level, v_diff, v_starts,
      v_starts + greatest(coalesce(p_time_cap_seconds, 600), 10) * interval '1 second',
      'live'
    )
    returning * into r;

  insert into public.round_results (round_id, user_id, status)
    values (r.id, m.created_by, 'solving'), (r.id, m.opponent_id, 'solving');

  insert into public.level_plays (user_id, level_id, context, played_at)
    values (m.created_by, v_level, 'match', now()), (m.opponent_id, v_level, 'match', now())
    on conflict (user_id, level_id) do update set played_at = excluded.played_at, context = excluded.context;

  update public.levels set play_count = play_count + 1 where id = v_level;

  update public.matches
    set status = 'active',
        started_at = coalesce(started_at, now()),
        current_round = v_n,
        ready = '{}'
    where id = m.id;

  return to_jsonb(r) || jsonb_build_object('created', true, 'pick_reason', v_reason);
end;
$$;

-- internal: round + results + match totals as jsonb
create or replace function public._round_summary(p_round_id uuid)
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'round', to_jsonb(r),
    'results', coalesce((
      select jsonb_agg(to_jsonb(rr) order by rr.user_id)
      from public.round_results rr where rr.round_id = r.id
    ), '[]'::jsonb),
    'match', jsonb_build_object(
      'id', m.id, 'status', m.status, 'current_round', m.current_round, 'total_rounds', m.total_rounds,
      'score_creator', m.score_creator, 'score_opponent', m.score_opponent, 'winner_id', m.winner_id
    )
  )
  from public.match_rounds r
  join public.matches m on m.id = r.match_id
  where r.id = p_round_id;
$$;

-- Resolve a round once everyone is done or the deadline passed. Idempotent (FOR UPDATE).
-- Scoring (PLAN §10): fastest finisher 1000; others round(1000*fastest/their); gave_up/timeout 0;
-- exact tie → both 1000, no round winner. After the last round, completes the match with
-- tie-breaks: total score → rounds won → lower total time over rounds both finished → tie (null).
-- → { resolved: bool, already?: bool, round, results, match }
create or replace function public.resolve_round(p_round_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.match_rounds%rowtype;
  m public.matches%rowtype;
  v_now timestamptz := clock_timestamp();
  v_fastest int;
  v_cnt int;
  v_winner uuid;
  v_wins_c int;
  v_wins_o int;
  v_time_c bigint;
  v_time_o bigint;
  v_match_winner uuid;
begin
  select * into r from public.match_rounds where id = p_round_id for update;
  if not found then raise exception 'round_not_found'; end if;

  if r.status = 'resolved' then
    return public._round_summary(p_round_id) || jsonb_build_object('resolved', true, 'already', true);
  end if;

  if exists (select 1 from public.round_results where round_id = r.id and status = 'solving') then
    if v_now <= r.deadline_at then
      return jsonb_build_object('resolved', false, 'round_id', r.id);
    end if;
    update public.round_results set status = 'timeout', score = 0
      where round_id = r.id and status = 'solving';
  end if;

  select min(time_ms) into v_fastest
    from public.round_results where round_id = r.id and status = 'finished';

  update public.round_results
    set score = case
      when status = 'finished' and v_fastest is not null and time_ms is not null then
        case when time_ms <= v_fastest then 1000
             else round(1000.0 * v_fastest / time_ms)::int end
      else 0
    end
    where round_id = r.id;

  select count(*) into v_cnt
    from public.round_results where round_id = r.id and status = 'finished' and time_ms = v_fastest;
  if v_cnt = 1 then
    select user_id into v_winner
      from public.round_results where round_id = r.id and status = 'finished' and time_ms = v_fastest;
  end if;

  update public.match_rounds
    set status = 'resolved', winner_id = v_winner, resolved_at = v_now
    where id = r.id;

  -- match totals (recomputed from all rounds, so re-runs can't double count)
  select * into m from public.matches where id = r.match_id for update;

  update public.matches mm
    set score_creator = coalesce((
          select sum(rr.score) from public.round_results rr
          join public.match_rounds mr on mr.id = rr.round_id
          where mr.match_id = m.id and rr.user_id = m.created_by), 0),
        score_opponent = coalesce((
          select sum(rr.score) from public.round_results rr
          join public.match_rounds mr on mr.id = rr.round_id
          where mr.match_id = m.id and rr.user_id = m.opponent_id), 0),
        ready = '{}'
    where mm.id = m.id
    returning * into m;

  if r.round_number >= m.total_rounds and m.status = 'active' then
    select count(*) filter (where winner_id = m.created_by),
           count(*) filter (where winner_id = m.opponent_id)
      into v_wins_c, v_wins_o
      from public.match_rounds where match_id = m.id and status = 'resolved';

    select coalesce(sum(c.time_ms), 0), coalesce(sum(o.time_ms), 0)
      into v_time_c, v_time_o
      from public.match_rounds mr
      join public.round_results c on c.round_id = mr.id and c.user_id = m.created_by and c.status = 'finished'
      join public.round_results o on o.round_id = mr.id and o.user_id = m.opponent_id and o.status = 'finished'
      where mr.match_id = m.id;

    v_match_winner := case
      when m.score_creator > m.score_opponent then m.created_by
      when m.score_opponent > m.score_creator then m.opponent_id
      when v_wins_c > v_wins_o then m.created_by
      when v_wins_o > v_wins_c then m.opponent_id
      when v_time_c < v_time_o then m.created_by
      when v_time_o < v_time_c then m.opponent_id
      else null
    end;

    update public.matches
      set status = 'completed', winner_id = v_match_winner, ended_at = v_now
      where id = m.id;
  end if;

  return public._round_summary(r.id) || jsonb_build_object('resolved', true, 'already', false);
end;
$$;

-- Increment a player's hint count for a live round (route: POST /api/rounds/[id]/hint).
-- → new hints_used
create or replace function public.record_hint(p_round_id uuid, p_user_id uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_hints int;
begin
  update public.round_results rr
    set hints_used = rr.hints_used + 1
    from public.match_rounds r
    where rr.round_id = p_round_id and rr.user_id = p_user_id and rr.status = 'solving'
      and r.id = rr.round_id and r.status = 'live'
      and clock_timestamp() between r.starts_at and r.deadline_at
    returning rr.hints_used into v_hints;
  if v_hints is null then raise exception 'round_not_live'; end if;
  return v_hints;
end;
$$;

-- Stamp a finish. Call ONLY after the route handler validated the submitted path server-side.
-- time_ms = (clock_timestamp() - starts_at) + hints_used * p_hint_penalty_seconds * 1000
-- (p_hint_penalty_seconds is PER HINT, i.e. HINT_PENALTY_SECONDS; hints_used is the greater of the
-- stored count from record_hint and p_hints_used). Past the deadline → round resolves as timeout.
-- When nobody is still solving, resolve_round runs in the same transaction.
-- → { status, time_ms, raw_time_ms, hints_used, finished_at, already, round_resolved, summary }
create or replace function public.record_finish(
  p_round_id uuid,
  p_user_id uuid,
  p_hint_penalty_seconds integer default 0,
  p_backtracks integer default 0,
  p_hints_used integer default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  r  public.match_rounds%rowtype;
  rr public.round_results%rowtype;
  v_raw int;
  v_hints int;
  v_time int;
  v_res jsonb;
begin
  select * into r from public.match_rounds where id = p_round_id for update;
  if not found then raise exception 'round_not_found'; end if;

  select * into rr from public.round_results
    where round_id = p_round_id and user_id = p_user_id for update;
  if not found then raise exception 'not_in_round'; end if;

  if rr.status <> 'solving' or r.status = 'resolved' then
    return jsonb_build_object(
      'status', rr.status, 'time_ms', rr.time_ms, 'raw_time_ms', rr.raw_time_ms,
      'hints_used', rr.hints_used, 'finished_at', rr.finished_at, 'already', true,
      'round_resolved', r.status = 'resolved'
    );
  end if;

  if v_now < r.starts_at then raise exception 'round_not_started'; end if;

  if v_now > r.deadline_at then
    v_res := public.resolve_round(p_round_id);
    return jsonb_build_object(
      'status', 'timeout', 'time_ms', null, 'raw_time_ms', null, 'hints_used', rr.hints_used,
      'finished_at', null, 'already', false, 'round_resolved', true, 'summary', v_res
    );
  end if;

  v_raw := floor(extract(epoch from (v_now - r.starts_at)) * 1000)::int;
  v_hints := greatest(coalesce(p_hints_used, 0), rr.hints_used);
  v_time := v_raw + v_hints * greatest(coalesce(p_hint_penalty_seconds, 0), 0) * 1000;

  update public.round_results
    set status = 'finished', finished_at = v_now, raw_time_ms = v_raw, time_ms = v_time,
        backtracks = greatest(coalesce(p_backtracks, 0), 0), hints_used = v_hints
    where round_id = p_round_id and user_id = p_user_id;

  update public.match_rounds
    set first_finished_at = coalesce(first_finished_at, v_now)
    where id = p_round_id;

  if not exists (select 1 from public.round_results where round_id = p_round_id and status = 'solving') then
    v_res := public.resolve_round(p_round_id);
  end if;

  return jsonb_build_object(
    'status', 'finished', 'time_ms', v_time, 'raw_time_ms', v_raw, 'hints_used', v_hints,
    'finished_at', v_now, 'already', false,
    'round_resolved', v_res is not null and coalesce((v_res ->> 'resolved')::boolean, false),
    'summary', v_res
  );
end;
$$;

-- Player gives up. Allowed only once the opponent has finished, or after the deadline.
-- → { status, round_resolved, summary }
create or replace function public.record_give_up(p_round_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  r  public.match_rounds%rowtype;
  rr public.round_results%rowtype;
  v_res jsonb;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select * into r from public.match_rounds where id = p_round_id for update;
  if not found then raise exception 'round_not_found'; end if;

  select * into rr from public.round_results
    where round_id = p_round_id and user_id = v_uid for update;
  if not found then raise exception 'round_not_found'; end if;

  if rr.status <> 'solving' or r.status = 'resolved' then
    return jsonb_build_object('status', rr.status, 'already', true, 'round_resolved', r.status = 'resolved');
  end if;

  if r.first_finished_at is null and clock_timestamp() <= r.deadline_at then
    raise exception 'give_up_not_allowed';
  end if;

  update public.round_results set status = 'gave_up', score = 0, time_ms = null
    where round_id = p_round_id and user_id = v_uid;

  if not exists (select 1 from public.round_results where round_id = p_round_id and status = 'solving') then
    v_res := public.resolve_round(p_round_id);
  end if;

  return jsonb_build_object(
    'status', 'gave_up', 'already', false,
    'round_resolved', v_res is not null and coalesce((v_res ->> 'resolved')::boolean, false),
    'summary', v_res
  );
end;
$$;

-- ═════════════════════════════════════════════════════════
-- Scheduler (service role only)
-- ═════════════════════════════════════════════════════════

-- Lease-based lock on scheduler_config.lock_until. → true if acquired.
create or replace function public.try_scheduler_lock(p_lease_seconds integer default 280)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ok boolean := false;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('tincan_scheduler', 0)) then
    return false;
  end if;
  insert into public.scheduler_config (id) values (1) on conflict (id) do nothing;
  update public.scheduler_config
    set lock_until = clock_timestamp() + greatest(coalesce(p_lease_seconds, 280), 1) * interval '1 second'
    where id = 1 and (lock_until is null or lock_until < clock_timestamp())
    returning true into v_ok;
  return coalesce(v_ok, false);
end;
$$;

create or replace function public.release_scheduler_lock()
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.scheduler_config set lock_until = null where id = 1;
$$;

-- Add usage for a provider (resets counters on a new UTC day). Optionally set a cooldown and
-- track consecutive errors (p_error true → +1, false → reset to 0, null → unchanged).
-- → llm_provider_state row as jsonb
create or replace function public.bump_provider_usage(
  p_provider text,
  p_requests integer default 1,
  p_tokens integer default 0,
  p_cooldown_until timestamptz default null,
  p_error boolean default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  s public.llm_provider_state%rowtype;
begin
  insert into public.llm_provider_state (provider, day) values (p_provider, v_today)
    on conflict (provider) do nothing;

  update public.llm_provider_state
    set requests_today = case when day = v_today then requests_today else 0 end + coalesce(p_requests, 0),
        tokens_today   = case when day = v_today then tokens_today else 0 end + coalesce(p_tokens, 0),
        day = v_today,
        cooldown_until = coalesce(p_cooldown_until, cooldown_until),
        consecutive_errors = case
          when p_error is null then consecutive_errors
          when p_error then least(consecutive_errors + 1, 32767)
          else 0 end,
        updated_at = now()
    where provider = p_provider
    returning * into s;

  return to_jsonb(s);
end;
$$;

-- Cheap periodic cleanup (called by the scheduler tick; also safe to call ad hoc).
-- expire invites, expire match invites, abandon idle matches (30 min), resolve overdue rounds,
-- purge raw model responses older than 30 days. → counts as jsonb
create or replace function public.run_housekeeping()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_invites int;
  v_match_inv int;
  v_abandoned int;
  v_rounds int := 0;
  v_raw int;
  v_round_id uuid;
begin
  delete from public.partnerships
    where status = 'pending' and code_expires_at < now() - interval '1 day';
  get diagnostics v_invites = row_count;

  update public.matches set status = 'expired', ended_at = now()
    where status = 'invited' and invite_expires_at <= now();
  get diagnostics v_match_inv = row_count;

  for v_round_id in
    select id from public.match_rounds where status <> 'resolved' and deadline_at < clock_timestamp()
  loop
    perform public.resolve_round(v_round_id);
    v_rounds := v_rounds + 1;
  end loop;

  update public.matches set status = 'abandoned', ended_at = now(), ready = '{}'
    where status in ('lobby','active') and updated_at < now() - interval '30 minutes'
      and not exists (
        select 1 from public.match_rounds mr
        where mr.match_id = matches.id and mr.status <> 'resolved'
      );
  get diagnostics v_abandoned = row_count;

  update public.generation_attempts set raw_response = null
    where raw_response is not null and created_at < now() - interval '30 days';
  get diagnostics v_raw = row_count;

  return jsonb_build_object(
    'invites_deleted', v_invites, 'match_invites_expired', v_match_inv,
    'rounds_resolved', v_rounds, 'matches_abandoned', v_abandoned, 'raw_responses_purged', v_raw
  );
end;
$$;

-- ═════════════════════════════════════════════════════════
-- History view
-- ═════════════════════════════════════════════════════════
create or replace view public.v_match_summary
with (security_invoker = true)
as
select
  m.id,
  m.partnership_id,
  m.game_key,
  m.created_by,
  m.opponent_id,
  m.status,
  m.grid_size,
  m.difficulty,
  m.total_rounds,
  m.current_round,
  m.score_creator,
  m.score_opponent,
  m.winner_id,
  m.created_at,
  m.started_at,
  m.ended_at,
  coalesce(s.rounds_played, 0)       as rounds_played,
  coalesce(s.creator_rounds_won, 0)  as creator_rounds_won,
  coalesce(s.opponent_rounds_won, 0) as opponent_rounds_won,
  s.creator_total_ms,
  s.opponent_total_ms,
  s.creator_best_ms,
  s.opponent_best_ms
from public.matches m
left join lateral (
  select
    count(*) filter (where r.status = 'resolved')                          as rounds_played,
    count(*) filter (where r.winner_id = m.created_by)                     as creator_rounds_won,
    count(*) filter (where r.winner_id = m.opponent_id)                    as opponent_rounds_won,
    sum(c.time_ms) filter (where c.status = 'finished')                    as creator_total_ms,
    sum(o.time_ms) filter (where o.status = 'finished')                    as opponent_total_ms,
    min(c.time_ms) filter (where c.status = 'finished')                    as creator_best_ms,
    min(o.time_ms) filter (where o.status = 'finished')                    as opponent_best_ms
  from public.match_rounds r
  left join public.round_results c on c.round_id = r.id and c.user_id = m.created_by
  left join public.round_results o on o.round_id = r.id and o.user_id = m.opponent_id
  where r.match_id = m.id
) s on true;

revoke all on public.v_match_summary from anon;
grant select on public.v_match_summary to authenticated, service_role;

-- ═════════════════════════════════════════════════════════
-- Function privileges
-- ═════════════════════════════════════════════════════════
-- Postgres grants EXECUTE to PUBLIC by default and Supabase adds anon/authenticated grants,
-- so revoke everything first, then grant deliberately.
revoke all on function public.server_time() from public, anon, authenticated;
revoke all on function public.username_available(text) from public, anon, authenticated;
revoke all on function public._gen_invite_code() from public, anon, authenticated;
revoke all on function public._normalize_invite_code(text) from public, anon, authenticated;
revoke all on function public.create_partner_invite() from public, anon, authenticated;
revoke all on function public.peek_partner_invite(text) from public, anon, authenticated;
revoke all on function public.accept_partner_invite(text) from public, anon, authenticated;
revoke all on function public.unpair() from public, anon, authenticated;
revoke all on function public.create_match(integer, text, integer) from public, anon, authenticated;
revoke all on function public.respond_match(uuid, boolean) from public, anon, authenticated;
revoke all on function public.cancel_match(uuid) from public, anon, authenticated;
revoke all on function public.set_ready(uuid) from public, anon, authenticated;
revoke all on function public.pick_level(uuid, integer, text, uuid[]) from public, anon, authenticated;
revoke all on function public.start_round(uuid, integer, uuid, integer, integer) from public, anon, authenticated;
revoke all on function public._round_summary(uuid) from public, anon, authenticated;
revoke all on function public.resolve_round(uuid) from public, anon, authenticated;
revoke all on function public.record_hint(uuid, uuid) from public, anon, authenticated;
revoke all on function public.record_finish(uuid, uuid, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.record_give_up(uuid) from public, anon, authenticated;
revoke all on function public.try_scheduler_lock(integer) from public, anon, authenticated;
revoke all on function public.release_scheduler_lock() from public, anon, authenticated;
revoke all on function public.bump_provider_usage(text, integer, integer, timestamptz, boolean) from public, anon, authenticated;
revoke all on function public.run_housekeeping() from public, anon, authenticated;

-- anyone (incl. logged-out signup form / join page)
grant execute on function public.server_time() to anon, authenticated, service_role;
grant execute on function public.username_available(text) to anon, authenticated, service_role;
grant execute on function public.peek_partner_invite(text) to anon, authenticated, service_role;

-- players
grant execute on function public.create_partner_invite() to authenticated, service_role;
grant execute on function public.accept_partner_invite(text) to authenticated, service_role;
grant execute on function public.unpair() to authenticated, service_role;
grant execute on function public.create_match(integer, text, integer) to authenticated, service_role;
grant execute on function public.respond_match(uuid, boolean) to authenticated, service_role;
grant execute on function public.cancel_match(uuid) to authenticated, service_role;
grant execute on function public.set_ready(uuid) to authenticated, service_role;
grant execute on function public.record_give_up(uuid) to authenticated, service_role;

-- match authority + scheduler: service role only
grant execute on function public._gen_invite_code() to service_role;
grant execute on function public._normalize_invite_code(text) to service_role;
grant execute on function public.pick_level(uuid, integer, text, uuid[]) to service_role;
grant execute on function public.start_round(uuid, integer, uuid, integer, integer) to service_role;
grant execute on function public._round_summary(uuid) to service_role;
grant execute on function public.resolve_round(uuid) to service_role;
grant execute on function public.record_hint(uuid, uuid) to service_role;
grant execute on function public.record_finish(uuid, uuid, integer, integer, integer) to service_role;
grant execute on function public.try_scheduler_lock(integer) to service_role;
grant execute on function public.release_scheduler_lock() to service_role;
grant execute on function public.bump_provider_usage(text, integer, integer, timestamptz, boolean) to service_role;
grant execute on function public.run_housekeeping() to service_role;
