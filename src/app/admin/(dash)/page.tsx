import Link from 'next/link';
import { requireAdminPage } from '@/server/admin/guard';
import { getAdminDb } from '@/server/levels/admin-store';
import { DIFFICULTIES, SIZES, overviewData } from '@/server/admin/data';
import { groqBudgetLimit, inCooldown, requestsToday, tokensToday } from '@/server/scheduler/config';
import { ActionForm } from '../_components/ActionForm';
import { Badge, Empty, PageHeader, Section, TableWrap, btn, btnPrimary, fmtDate, fmtNum, statusTone, td, th } from '../_components/ui';
import { runTickNowAction, setFrozenAction } from '../actions';

export const maxDuration = 300;

export default async function AdminOverview() {
  await requireAdminPage();
  const d = await overviewData(getAdminDb());
  const now = new Date();
  const count = (size: number, difficulty: string, status: string) => d.counts.find((c) => c.size === size && c.difficulty === difficulty && c.status === status)?.count ?? 0;
  const groqLimit = groqBudgetLimit(d.cfg);

  return (
    <>
      <PageHeader title="Overview" sub={`Server time ${fmtDate(now.toISOString())}`} actions={<ActionForm action={runTickNowAction} className="flex flex-col items-end" pendingText="Running a tick (up to ~2½ min)…"><button className={btn}>Run a tick now</button></ActionForm>} />

      <div className="grid gap-4 lg:grid-cols-3">
        <Section
          title="Scheduler"
          className="lg:col-span-1"
          actions={d.cfg.frozen ? <Badge tone="bad">paused</Badge> : d.cfg.generation_enabled ? <Badge tone="ok">running</Badge> : <Badge tone="warn">schedule off</Badge>}
        >
          <p className="text-sm text-muted">
            {d.cfg.frozen
              ? 'Everything is paused: no generation and no retention. The level pool stays as it is.'
              : `Mode ${d.cfg.gen_mode} · ${d.cfg.provider_order.join(' → ')} · ${d.cfg.min_seconds_between_calls}s between calls · effort ${d.cfg.reasoning_effort}${d.cfg.engine_fallback_enabled ? ' · engine fallback on' : ''}`}
          </p>
          <ActionForm action={setFrozenAction} className="mt-4" confirm={d.cfg.frozen ? undefined : 'Pause all generation and retention?'}>
            <input type="hidden" name="frozen" value={d.cfg.frozen ? 'false' : 'true'} />
            <button className={`h-14 w-full rounded-2xl text-lg font-semibold ${d.cfg.frozen ? 'bg-ok text-white' : 'bg-ink text-bg'}`}>{d.cfg.frozen ? '▶ Resume everything' : '⏸ Pause all'}</button>
          </ActionForm>
        </Section>

        <Section title="Today" className="lg:col-span-2">
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <p className="text-3xl font-semibold tabular-nums">
              {d.generatedToday}
              <span className="text-lg text-muted"> / {d.quota}</span>
            </p>
            <p className="text-sm text-muted">levels generated today (UTC) vs. daily slot quota</p>
          </div>
          <h3 className="mt-4 mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Next slots</h3>
          {d.next.length ? (
            <ul className="divide-y divide-line text-sm">
              {d.next.map((n) => (
                <li key={`${n.slot.id}-${n.runDate}`} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <span>
                    <span className="font-medium tabular-nums">{n.slot.local_time.slice(0, 5)}</span> <span className="text-muted">{n.slot.timezone}</span> · {n.slot.difficulty} {n.slot.size}×{n.slot.size} ×{n.slot.count}
                  </span>
                  <span className="text-muted">{n.overdue ? <Badge tone="warn">due — next tick</Badge> : fmtDate(n.at.toISOString())}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No enabled slots.</Empty>
          )}
        </Section>

        <Section title="Level pool" className="lg:col-span-2" actions={<Link href="/admin/levels" className="text-sm text-muted underline">browse</Link>}>
          <TableWrap>
            <thead>
              <tr>
                <th className={th}>Size</th>
                {DIFFICULTIES.map((x) => (
                  <th key={x} className={th}>
                    {x}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SIZES.map((s) => (
                <tr key={s}>
                  <td className={`${td} font-medium`}>
                    {s}×{s}
                  </td>
                  {DIFFICULTIES.map((x) => (
                    <td key={x} className={td}>
                      <Link href={`/admin/levels?size=${s}&d=${x}&status=active`} className="font-semibold tabular-nums">
                        {count(s, x, 'active')}
                      </Link>{' '}
                      <span className="text-xs text-muted">active</span>
                      <span className="text-xs text-muted"> · {count(s, x, 'retired')} retired</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Section>

        <Section title="Providers today">
          <ul className="flex flex-col gap-3 text-sm">
            {(['groq', 'nim'] as const).map((p) => {
              const s = d.providers.find((x) => x.provider === p);
              const tok = tokensToday(s, now);
              return (
                <li key={p}>
                  <div className="flex items-center justify-between">
                    <span className="font-medium uppercase">{p}</span>
                    {inCooldown(s, now) ? <Badge tone="warn">cooldown until {fmtDate(s!.cooldown_until)}</Badge> : <Badge tone="ok">ready</Badge>}
                  </div>
                  <p className="text-muted">
                    {requestsToday(s, now)} req · {fmtNum(tok)}
                    {p === 'groq' ? ` / ${fmtNum(groqLimit)} tokens (stop at ${Math.round(d.cfg.budget_stop_ratio * 100)}% of ${fmtNum(d.cfg.groq_daily_token_budget)})` : ' tokens'}
                    {s && s.consecutive_errors > 0 ? ` · ${s.consecutive_errors} errors in a row` : ''}
                  </p>
                  {p === 'groq' && (
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2">
                      <div className="h-full bg-them" style={{ width: `${Math.min(100, (tok / Math.max(1, groqLimit)) * 100)}%` }} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Section>

        <Section title="Recent jobs" className="lg:col-span-2" actions={<Link href="/admin/jobs" className="text-sm text-muted underline">all jobs</Link>}>
          {d.jobs.length ? (
            <TableWrap>
              <thead>
                <tr>
                  <th className={th}>Created</th>
                  <th className={th}>Kind</th>
                  <th className={th}>Bucket</th>
                  <th className={th}>Status</th>
                  <th className={th}>Made</th>
                  <th className={th}>Tokens</th>
                </tr>
              </thead>
              <tbody>
                {d.jobs.map((j) => (
                  <tr key={j.id}>
                    <td className={td}>
                      <Link href={`/admin/jobs/${j.id}`} className="underline decoration-line underline-offset-2">
                        {fmtDate(j.created_at)}
                      </Link>
                    </td>
                    <td className={td}>{j.kind}</td>
                    <td className={td}>
                      {j.difficulty} {j.size}×{j.size}
                    </td>
                    <td className={td}>
                      <Badge tone={statusTone(j.status)}>{j.status}</Badge>
                    </td>
                    <td className={`${td} tabular-nums`}>
                      {j.produced}/{j.requested}
                    </td>
                    <td className={`${td} tabular-nums`}>{fmtNum(j.tokens)}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          ) : (
            <Empty>No jobs yet.</Empty>
          )}
        </Section>

        <Section title="Recent failed attempts">
          {d.failures.length ? (
            <ul className="flex flex-col gap-2 text-sm">
              {d.failures.map((f) => (
                <li key={f.id}>
                  <Link href={`/admin/jobs/${f.job_run_id}`} className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={statusTone(f.outcome)}>{f.outcome}</Badge>
                    <span className="text-muted">{f.provider}</span>
                    <span className="text-xs text-muted">{fmtDate(f.created_at)}</span>
                  </Link>
                  {f.error_detail && <p className="mt-0.5 line-clamp-2 text-xs text-muted">{f.error_detail}</p>}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No failures.</Empty>
          )}
        </Section>
      </div>
      <p className="mt-6 text-xs text-muted">
        <Link href="/admin/generate" className={btnPrimary}>
          Generate levels
        </Link>
      </p>
    </>
  );
}
