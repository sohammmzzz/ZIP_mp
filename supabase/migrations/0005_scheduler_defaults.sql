-- tincan 0005: scheduler defaults tuned from the LLM probe/seed runs (PLAN §5.6, §6.2).
--   min_seconds_between_calls 75 → 20   (low effort uses far fewer tokens per attempt)
--   reasoning_effort        'medium' → 'low'
--   engine_fallback_enabled stays false (no "empty pools only" mode exists in the schema)
-- Only rows still at the previous defaults are changed, so admin edits are kept.

alter table public.scheduler_config alter column min_seconds_between_calls set default 20;
alter table public.scheduler_config alter column reasoning_effort set default 'low';

update public.scheduler_config set min_seconds_between_calls = 20, updated_at = now()
  where id = 1 and min_seconds_between_calls = 75;
update public.scheduler_config set reasoning_effort = 'low', updated_at = now()
  where id = 1 and reasoning_effort = 'medium';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'scheduler_config_reasoning_effort_check') then
    alter table public.scheduler_config
      add constraint scheduler_config_reasoning_effort_check check (reasoning_effort in ('low','medium','high'));
  end if;
end;
$$;
