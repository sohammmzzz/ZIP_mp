import { requireAdminPage } from '@/server/admin/guard';
import { getAdminDb } from '@/server/levels/admin-store';
import { schedulerData, type SlotRow } from '@/server/admin/data';
import { groqBudgetLimit } from '@/server/scheduler/config';
import { ActionForm } from '../../_components/ActionForm';
import { Badge, Empty, PageHeader, Section, btn, btnDanger, btnPrimary, fmtDate, fmtNum, input, label } from '../../_components/ui';
import { saveConfigAction, saveSlotAction } from '../../actions';

const check = 'flex items-center gap-2 text-sm text-ink';

function SlotForm({ slot }: { slot?: SlotRow }) {
  return (
    <ActionForm action={saveSlotAction} className="flex flex-wrap items-end gap-2 py-2.5">
      {slot && <input type="hidden" name="id" value={slot.id} />}
      <label className={label}>
        time
        <input name="local_time" type="time" defaultValue={slot?.local_time.slice(0, 5) ?? '12:00'} required className={`${input} w-28`} />
      </label>
      <label className={label}>
        timezone
        <input name="timezone" defaultValue={slot?.timezone ?? 'UTC'} required className={`${input} w-40`} placeholder="Europe/London" />
      </label>
      <label className={label}>
        difficulty
        <select name="difficulty" defaultValue={slot?.difficulty ?? 'medium'} className={input}>
          <option>easy</option>
          <option>medium</option>
          <option>hard</option>
        </select>
      </label>
      <label className={label}>
        size
        <select name="size" defaultValue={String(slot?.size ?? 6)} className={input}>
          <option value="6">6×6</option>
          <option value="7">7×7</option>
        </select>
      </label>
      <label className={label}>
        count
        <input name="count" type="number" min={1} max={20} defaultValue={slot?.count ?? 1} className={`${input} w-16`} />
      </label>
      <label className={`${check} h-9`}>
        <input type="checkbox" name="enabled" defaultChecked={slot?.enabled ?? true} className="size-4 accent-[var(--ink)]" /> on
      </label>
      <button name="op" value="save" className={slot ? btn : btnPrimary}>
        {slot ? 'Save' : 'Add slot'}
      </button>
      {slot && (
        <button name="op" value="delete" className={btnDanger} data-confirm="Remove this slot? Past job runs are kept.">
          Remove
        </button>
      )}
    </ActionForm>
  );
}

export default async function SchedulerPage() {
  await requireAdminPage();
  const { cfg, slots, next } = await schedulerData(getAdminDb());
  const quota = slots.filter((s) => s.enabled).reduce((n, s) => n + s.count, 0);
  const perDiff = (['easy', 'medium', 'hard'] as const).map((d) => `${d} ${slots.filter((s) => s.enabled && s.difficulty === d).reduce((n, s) => n + s.count, 0)}`);

  return (
    <>
      <PageHeader title="Scheduler" sub="Timings live in the database: changes apply on the next tick (every ~10 min), no redeploy." />
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Section title="Settings">
          <ActionForm action={saveConfigAction} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <label className={`${check} col-span-2 sm:col-span-3`}>
              <input type="checkbox" name="generation_enabled" defaultChecked={cfg.generation_enabled} className="size-4 accent-[var(--ink)]" />
              Scheduled generation enabled <span className="text-muted">(manual jobs run regardless; “Pause all” stops everything)</span>
            </label>
            <label className={`${check} col-span-2 sm:col-span-3`}>
              <input type="checkbox" name="retention_enabled" defaultChecked={cfg.retention_enabled} className="size-4 accent-[var(--ink)]" />
              Daily retention enabled
            </label>
            <label className={`${check} col-span-2 sm:col-span-3`}>
              <input type="checkbox" name="engine_fallback_enabled" defaultChecked={cfg.engine_fallback_enabled} className="size-4 accent-[var(--ink)]" />
              Engine fallback (algorithmic level when every LLM attempt fails or no provider is available)
            </label>
            <label className={label}>
              mode
              <select name="gen_mode" defaultValue={cfg.gen_mode} className={input}>
                <option>guided</option>
                <option>freeform</option>
                <option>mixed</option>
              </select>
            </label>
            <label className={label}>
              provider order
              <select name="provider_order" defaultValue={cfg.provider_order.join(',')} className={input}>
                <option value="groq,nim">groq → nim</option>
                <option value="nim,groq">nim → groq</option>
                <option value="groq">groq only</option>
                <option value="nim">nim only</option>
              </select>
            </label>
            <label className={label}>
              reasoning effort
              <select name="reasoning_effort" defaultValue={cfg.reasoning_effort} className={input}>
                <option>low</option>
                <option>medium</option>
                <option>high</option>
              </select>
            </label>
            <label className={label}>
              max attempts groq
              <input name="max_attempts_groq" type="number" min={0} max={10} defaultValue={cfg.max_attempts_groq} className={input} />
            </label>
            <label className={label}>
              max attempts nim
              <input name="max_attempts_nim" type="number" min={0} max={10} defaultValue={cfg.max_attempts_nim} className={input} />
            </label>
            <label className={label}>
              min seconds between calls
              <input name="min_seconds_between_calls" type="number" min={0} max={3600} defaultValue={cfg.min_seconds_between_calls} className={input} />
            </label>
            <label className={label}>
              groq daily token budget
              <input name="groq_daily_token_budget" type="number" min={0} step={1000} defaultValue={cfg.groq_daily_token_budget} className={input} />
            </label>
            <label className={label}>
              stop groq at (ratio)
              <input name="budget_stop_ratio" type="number" min={0} max={1} step={0.01} defaultValue={cfg.budget_stop_ratio} className={input} />
            </label>
            <p className="col-span-2 self-end text-xs text-muted sm:col-span-1">
              Groq stops at {fmtNum(groqBudgetLimit(cfg))} tokens/day, then NIM is used.
            </p>
            <div className="col-span-2 sm:col-span-3">
              <button className={btnPrimary}>Save settings</button>
            </div>
          </ActionForm>
        </Section>

        <Section title="Next 5 runs">
          {next.length ? (
            <ul className="divide-y divide-line text-sm">
              {next.map((n) => (
                <li key={`${n.slot.id}-${n.runDate}`} className="py-1.5">
                  <div className="font-medium">
                    {n.slot.difficulty} {n.slot.size}×{n.slot.size} ×{n.slot.count}
                  </div>
                  <div className="text-muted">{n.overdue ? <Badge tone="warn">due — next tick</Badge> : fmtDate(n.at.toISOString())}</div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No enabled slots.</Empty>
          )}
        </Section>
      </div>

      <Section title={`Slots · ${quota} levels/day (${perDiff.join(' · ')})`} className="mt-4">
        <p className="mb-2 text-xs text-muted">Each enabled slot creates one job per local day once its time has passed (idempotent per slot and date).</p>
        <div className="divide-y divide-line">
          {slots.length ? slots.map((s) => <SlotForm key={s.id} slot={s} />) : <Empty>No slots.</Empty>}
        </div>
        <h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted">Add a slot</h3>
        <SlotForm />
      </Section>
    </>
  );
}
