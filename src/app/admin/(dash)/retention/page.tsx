import { requireAdminPage } from '@/server/admin/guard';
import { getAdminDb } from '@/server/levels/admin-store';
import { dryRunRetention, loadRetentionPolicy } from '@/server/scheduler/retention';
import { loadSchedulerConfig } from '@/server/scheduler/config';
import { ActionForm } from '../../_components/ActionForm';
import { Badge, PageHeader, Section, btn, btnDanger, btnPrimary, fmtDate, input, label } from '../../_components/ui';
import { retentionAction } from '../../actions';

export const maxDuration = 120;

export default async function RetentionPage() {
  await requireAdminPage();
  const db = getAdminDb();
  const [policy, cfg] = await Promise.all([loadRetentionPolicy(db), loadSchedulerConfig(db)]);
  const { summary } = await dryRunRetention(db, policy);

  return (
    <>
      <PageHeader
        title="Retention"
        sub="Retire or delete old levels. Levels used in any match round are never deleted; they are retired instead (kept for history, never picked again)."
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Section title="Policy">
          <ActionForm action={retentionAction} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <label className={label}>
              mode
              <select name="mode" defaultValue={policy.mode} className={input}>
                <option value="none">none</option>
                <option value="keep_newest_n">keep newest N per bucket</option>
                <option value="retire_older_than_days">older than N days</option>
              </select>
            </label>
            <label className={label}>
              keep N per size×difficulty
              <input name="keep_n_per_bucket" type="number" min={0} defaultValue={policy.keep_n_per_bucket} className={input} />
            </label>
            <label className={label}>
              max age (days)
              <input name="max_age_days" type="number" min={0} defaultValue={policy.max_age_days} className={input} />
            </label>
            <label className={label}>
              action
              <select name="action" defaultValue={policy.action} className={input}>
                <option value="retire">retire</option>
                <option value="delete">delete (unused only)</option>
              </select>
            </label>
            <label className={label}>
              purge retired after (days)
              <input name="purge_retired_after_days" type="number" min={0} defaultValue={policy.purge_retired_after_days ?? ''} placeholder="off" className={input} />
            </label>
            <div className="col-span-2 flex flex-wrap gap-2 sm:col-span-3">
              <button name="op" value="save" className={btnPrimary}>
                Save
              </button>
              <button name="op" value="preview" className={btn}>
                Dry run (unsaved values)
              </button>
              <button name="op" value="run" className={btnDanger} data-confirm="Save this policy and apply it now?">
                Save &amp; run now
              </button>
            </div>
          </ActionForm>
        </Section>
        <Section title="Current policy, dry run">
          <p className="text-sm">
            Would retire <b>{summary.retire}</b>, delete <b>{summary.delete}</b>
            {summary.protectedFromDelete ? ` (${summary.protectedFromDelete} in matches → retire)` : ''}.
          </p>
          {summary.sample.retire.length > 0 && <p className="mt-1 text-xs text-muted">retire e.g. {summary.sample.retire.join(', ')}</p>}
          {summary.sample.delete.length > 0 && <p className="mt-1 text-xs text-muted">delete e.g. {summary.sample.delete.join(', ')}</p>}
          <p className="mt-3 text-sm text-muted">
            Daily run: {cfg.retention_enabled ? <Badge tone="ok">enabled</Badge> : <Badge>disabled</Badge>} {cfg.frozen && <Badge tone="bad">paused</Badge>}
          </p>
          <p className="mt-1 text-sm text-muted">Last run: {fmtDate(policy.last_run_at)}</p>
        </Section>
      </div>
    </>
  );
}
