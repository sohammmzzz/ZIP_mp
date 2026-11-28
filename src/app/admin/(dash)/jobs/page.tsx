import Link from 'next/link';
import { requireAdminPage } from '@/server/admin/guard';
import { getAdminDb } from '@/server/levels/admin-store';
import { JOBS_PAGE_SIZE, listJobs } from '@/server/admin/data';
import { Badge, Empty, PageHeader, Pager, TableWrap, btn, fmtDate, fmtNum, input, label, statusTone, td, th } from '../../_components/ui';

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
const STATUSES = ['pending', 'running', 'succeeded', 'partial', 'failed', 'cancelled'];
const KINDS = ['scheduled', 'manual', 'seed'];

function duration(a: string | null, b: string | null) {
  if (!a) return '—';
  const ms = (b ? Date.parse(b) : Date.now()) - Date.parse(a);
  if (ms < 60_000) return `${Math.round(ms / 1000)}s`;
  if (ms < 3600_000) return `${Math.round(ms / 60_000)}m`;
  return `${(ms / 3600_000).toFixed(1)}h`;
}

export default async function JobsPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const status = STATUSES.includes(one(sp.status)) ? one(sp.status) : undefined;
  const kind = KINDS.includes(one(sp.kind)) ? one(sp.kind) : undefined;
  const page = Math.max(1, Number(one(sp.page)) || 1);
  const { rows, total } = await listJobs(getAdminDb(), { status, kind, page });
  const href = (p: number) => {
    const q = new URLSearchParams();
    if (status) q.set('status', status);
    if (kind) q.set('kind', kind);
    if (p > 1) q.set('page', String(p));
    return `/admin/jobs${q.size ? `?${q}` : ''}`;
  };

  return (
    <>
      <PageHeader title="Jobs" sub="Generation job runs (scheduled slots, manual and seed). Open one to see every attempt." />
      <form method="get" className="mb-4 flex flex-wrap items-end gap-3">
        <label className={label}>
          status
          <select name="status" defaultValue={status ?? ''} className={input}>
            <option value="">any</option>
            {STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          kind
          <select name="kind" defaultValue={kind ?? ''} className={input}>
            <option value="">any</option>
            {KINDS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <button className={btn}>Filter</button>
      </form>
      {rows.length ? (
        <TableWrap>
          <thead>
            <tr>
              <th className={th}>Created</th>
              <th className={th}>Kind</th>
              <th className={th}>Bucket</th>
              <th className={th}>Status</th>
              <th className={th}>Made</th>
              <th className={th}>Attempts</th>
              <th className={th}>Tokens</th>
              <th className={th}>Duration</th>
              <th className={th}>Last error</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((j) => (
              <tr key={j.id}>
                <td className={td}>
                  <Link href={`/admin/jobs/${j.id}`} className="underline decoration-line underline-offset-2">
                    {fmtDate(j.created_at)}
                  </Link>
                </td>
                <td className={td}>
                  {j.kind}
                  {j.run_date ? <span className="text-muted"> · {j.run_date}</span> : null}
                </td>
                <td className={td}>
                  {j.difficulty} {j.size}×{j.size}
                </td>
                <td className={td}>
                  <Badge tone={statusTone(j.status)}>{j.status}</Badge>
                </td>
                <td className={`${td} tabular-nums`}>
                  {j.produced}/{j.requested}
                </td>
                <td className={`${td} tabular-nums`}>{j.attempts}</td>
                <td className={`${td} tabular-nums`}>{fmtNum(j.tokens)}</td>
                <td className={`${td} tabular-nums`}>{duration(j.started_at, j.finished_at)}</td>
                <td className={`${td} max-w-80 truncate text-xs text-muted`} title={j.last_error ?? ''}>
                  {j.last_error ?? ''}
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      ) : (
        <Empty>No jobs.</Empty>
      )}
      <Pager page={page} total={total} pageSize={JOBS_PAGE_SIZE} href={href} />
    </>
  );
}
