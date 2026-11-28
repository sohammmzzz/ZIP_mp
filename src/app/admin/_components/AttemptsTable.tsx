import type { AttemptRow } from '@/server/admin/data';
import { Badge, Empty, TableWrap, fmtDate, fmtNum, statusTone, td, th } from './ui';

export function AttemptsTable({ attempts, highlightLevelId }: { attempts: AttemptRow[]; highlightLevelId?: string }) {
  if (!attempts.length) return <Empty>No attempts recorded.</Empty>;
  return (
    <TableWrap>
      <thead>
        <tr>
          <th className={th}>#</th>
          <th className={th}>Outcome</th>
          <th className={th}>Provider / model</th>
          <th className={th}>Mode</th>
          <th className={th}>Tokens (p/c/r)</th>
          <th className={th}>Latency</th>
          <th className={th}>Detail</th>
          <th className={th}>At</th>
        </tr>
      </thead>
      <tbody>
        {attempts.map((a) => (
          <tr key={a.id} className={a.level_id && a.level_id === highlightLevelId ? 'bg-ok/5' : undefined}>
            <td className={`${td} tabular-nums`}>{a.attempt_no}</td>
            <td className={td}>
              <Badge tone={statusTone(a.outcome)}>{a.outcome}</Badge>
            </td>
            <td className={`${td} max-w-48 truncate`} title={a.model}>
              {a.provider} <span className="text-muted">{a.model}</span>
            </td>
            <td className={td}>
              {a.gen_mode} <span className="text-muted">{a.prompt_version}</span>
            </td>
            <td className={`${td} tabular-nums`}>
              {a.prompt_tokens == null ? '—' : `${fmtNum(a.prompt_tokens)} / ${fmtNum(a.completion_tokens)} / ${fmtNum(a.reasoning_tokens)}`}
            </td>
            <td className={`${td} tabular-nums`}>{a.latency_ms == null ? '—' : `${(a.latency_ms / 1000).toFixed(1)}s`}</td>
            <td className={`${td} min-w-64 whitespace-normal text-xs text-muted`}>
              {a.error_detail ?? ''}
              {a.raw_response && (
                <details className="mt-1">
                  <summary className="cursor-pointer">raw response</summary>
                  <pre className="mt-1 max-h-64 max-w-xl overflow-auto whitespace-pre-wrap rounded-lg bg-surface-2 p-2 text-[11px] text-ink">{a.raw_response}</pre>
                </details>
              )}
            </td>
            <td className={td}>{fmtDate(a.created_at, { seconds: true })}</td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}
