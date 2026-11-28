import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdminPage } from '@/server/admin/guard';
import { getAdminDb } from '@/server/levels/admin-store';
import { getJob } from '@/server/admin/data';
import { ActionForm } from '../../../_components/ActionForm';
import { AttemptsTable } from '../../../_components/AttemptsTable';
import { Badge, PageHeader, Section, btn, fmtDate, fmtNum, statusTone } from '../../../_components/ui';
import { jobAction } from '../../../actions';

export const maxDuration = 300;

export default async function JobDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await getJob(getAdminDb(), id);
  if (!data) notFound();
  const { job: j, attempts, levels } = data;
  const tokens = attempts.reduce((n, a) => n + (a.prompt_tokens ?? 0) + (a.completion_tokens ?? 0), 0);
  const canRetry = ['failed', 'partial', 'cancelled'].includes(j.status);
  const canRun = ['pending', 'running'].includes(j.status);

  return (
    <>
      <PageHeader
        title={`${j.kind} job · ${j.difficulty} ${j.size}×${j.size}`}
        sub={
          <Link href="/admin/jobs" className="underline">
            ← all jobs
          </Link>
        }
        actions={
          <ActionForm action={jobAction} className="flex flex-wrap justify-end gap-2" pendingText="Working… (run now can take a few minutes)">
            <input type="hidden" name="id" value={j.id} />
            {canRun && (
              <button name="op" value="run" className={btn}>
                Run now
              </button>
            )}
            {canRetry && (
              <button name="op" value="retry" className={btn}>
                Retry
              </button>
            )}
            {canRun && (
              <button name="op" value="cancel" className={btn} data-confirm="Cancel this job?">
                Cancel
              </button>
            )}
          </ActionForm>
        }
      />
      <Section>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-muted">Status</dt>
            <dd>
              <Badge tone={statusTone(j.status)}>{j.status}</Badge>
            </dd>
          </div>
          <div>
            <dt className="text-muted">Produced</dt>
            <dd className="tabular-nums">
              {j.produced} / {j.requested}
            </dd>
          </div>
          <div>
            <dt className="text-muted">Attempts · tokens</dt>
            <dd className="tabular-nums">
              {j.attempts} · {fmtNum(j.tokens)} <span className="text-muted">({fmtNum(tokens)} p+c in attempts)</span>
            </dd>
          </div>
          <div>
            <dt className="text-muted">Run date / slot</dt>
            <dd>{j.run_date ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-muted">Created</dt>
            <dd>{fmtDate(j.created_at)}</dd>
          </div>
          <div>
            <dt className="text-muted">Started</dt>
            <dd>{fmtDate(j.started_at)}</dd>
          </div>
          <div>
            <dt className="text-muted">Finished</dt>
            <dd>{fmtDate(j.finished_at)}</dd>
          </div>
          <div>
            <dt className="text-muted">Options</dt>
            <dd className="text-xs">{j.progress?.options ? JSON.stringify(j.progress.options) : 'scheduler defaults'}</dd>
          </div>
        </dl>
        {j.last_error && <p className="mt-3 rounded-lg bg-you/10 p-2 text-xs text-you-ink">{j.last_error}</p>}
        {j.progress?.waiting && <p className="mt-2 text-xs text-warn">Waiting: {j.progress.waiting}</p>}
        {levels.length > 0 && (
          <p className="mt-3 flex flex-wrap gap-2 text-sm">
            Levels:
            {levels.map((l) => (
              <Link key={l.id} href={`/admin/levels/${l.id}`} className="font-mono underline">
                {l.code}
              </Link>
            ))}
          </p>
        )}
      </Section>
      <Section title={`Attempts (${attempts.length})`} className="mt-4">
        <AttemptsTable attempts={attempts} />
      </Section>
    </>
  );
}
