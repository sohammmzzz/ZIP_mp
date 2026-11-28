import Link from 'next/link';
import type { Difficulty } from '@/games/path/engine/types';
import { requireAdminPage } from '@/server/admin/guard';
import { getAdminDb } from '@/server/levels/admin-store';
import { LEVELS_PAGE_SIZE, listLevels, type LevelFilters } from '@/server/admin/data';
import { ActionForm } from '../../_components/ActionForm';
import { SelectAll } from '../../_components/SelectAll';
import { Badge, Empty, PageHeader, Pager, TableWrap, btn, btnDanger, fmtDate, fmtNum, input, label, statusTone, td, th } from '../../_components/ui';
import { levelsAction } from '../../actions';

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

function parseFilters(sp: SP): LevelFilters {
  const size = Number(one(sp.size));
  const d = one(sp.d);
  const status = one(sp.status);
  const source = one(sp.source);
  return {
    size: size === 6 || size === 7 ? size : undefined,
    difficulty: ['easy', 'medium', 'hard'].includes(d) ? (d as Difficulty) : undefined,
    status: status === 'active' || status === 'retired' ? status : undefined,
    source: ['llm', 'llm_repaired', 'engine'].includes(source) ? source : undefined,
    page: Math.max(1, Number(one(sp.page)) || 1),
  };
}

export default async function LevelsPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdminPage();
  const f = parseFilters(await searchParams);
  const { rows, total, used } = await listLevels(getAdminDb(), f);
  const qs = (page: number) => {
    const p = new URLSearchParams();
    if (f.size) p.set('size', String(f.size));
    if (f.difficulty) p.set('d', f.difficulty);
    if (f.status) p.set('status', f.status);
    if (f.source) p.set('source', f.source);
    if (page > 1) p.set('page', String(page));
    const s = p.toString();
    return `/admin/levels${s ? `?${s}` : ''}`;
  };

  return (
    <>
      <PageHeader title="Levels" sub="Filter, preview and manage the level pool. Levels used in a match can only be retired." />
      <form method="get" className="mb-4 flex flex-wrap items-end gap-3">
        <label className={label}>
          size
          <select name="size" defaultValue={f.size ?? ''} className={input}>
            <option value="">any</option>
            <option value="6">6×6</option>
            <option value="7">7×7</option>
          </select>
        </label>
        <label className={label}>
          difficulty
          <select name="d" defaultValue={f.difficulty ?? ''} className={input}>
            <option value="">any</option>
            <option value="easy">easy</option>
            <option value="medium">medium</option>
            <option value="hard">hard</option>
          </select>
        </label>
        <label className={label}>
          status
          <select name="status" defaultValue={f.status ?? ''} className={input}>
            <option value="">any</option>
            <option value="active">active</option>
            <option value="retired">retired</option>
          </select>
        </label>
        <label className={label}>
          source
          <select name="source" defaultValue={f.source ?? ''} className={input}>
            <option value="">any</option>
            <option value="llm">llm</option>
            <option value="llm_repaired">llm_repaired</option>
            <option value="engine">engine</option>
          </select>
        </label>
        <button className={btn}>Filter</button>
        <Link href="/admin/levels" className="h-9 px-2 text-sm leading-9 text-muted underline">
          reset
        </Link>
      </form>

      {rows.length ? (
        <ActionForm action={levelsAction}>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted">With selected:</span>
            <button name="op" value="retire" className={btn}>
              Retire
            </button>
            <button name="op" value="restore" className={btn}>
              Restore
            </button>
            <button name="op" value="delete" className={btnDanger} data-confirm="Delete the selected levels permanently? Levels used in matches are skipped.">
              Delete
            </button>
          </div>
          <TableWrap>
            <thead>
              <tr>
                <th className={th}>
                  <SelectAll />
                </th>
                <th className={th}>Code</th>
                <th className={th}>Status</th>
                <th className={th}>Score</th>
                <th className={th}>Chk / walls</th>
                <th className={th}>Logic</th>
                <th className={th}>Source</th>
                <th className={th}>Provider / model</th>
                <th className={th}>Tries · tokens</th>
                <th className={th}>Plays</th>
                <th className={th}>Created</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.id}>
                  <td className={td}>
                    <input type="checkbox" name="ids" value={l.id} aria-label={`select ${l.code}`} className="size-4 accent-[var(--ink)]" />
                  </td>
                  <td className={`${td} font-mono font-medium`}>
                    <Link href={`/admin/levels/${l.id}`} className="underline decoration-line underline-offset-2">
                      {l.code}
                    </Link>
                  </td>
                  <td className={td}>
                    <Badge tone={statusTone(l.status)}>{l.status}</Badge> {used.has(l.id) && <Badge tone="info">in match</Badge>}
                  </td>
                  <td className={`${td} tabular-nums`}>
                    {l.metrics?.score ?? '—'} <span className="text-muted">{l.metrics?.band}</span>
                  </td>
                  <td className={`${td} tabular-nums`}>
                    {l.metrics?.checkpoints ?? '—'} / {l.metrics?.walls ?? '—'}
                  </td>
                  <td className={`${td} tabular-nums`}>
                    {l.metrics ? `${Math.round(l.metrics.logicRatio * 100)}% · ${l.metrics.guesses}g` : '—'}
                  </td>
                  <td className={td}>{l.source}</td>
                  <td className={`${td} max-w-56 truncate`} title={l.model ?? ''}>
                    {l.provider ?? '—'} <span className="text-muted">{l.model}</span>
                  </td>
                  <td className={`${td} tabular-nums`}>
                    {l.attempts ?? '—'} · {fmtNum(l.total_tokens)}
                  </td>
                  <td className={`${td} tabular-nums`}>{l.play_count}</td>
                  <td className={td}>{fmtDate(l.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </ActionForm>
      ) : (
        <Empty>No levels match these filters.</Empty>
      )}
      <Pager page={f.page} total={total} pageSize={LEVELS_PAGE_SIZE} href={qs} />
      <p className="mt-2 text-xs text-muted">{rows.length ? `${rows.length} shown` : ''}</p>
    </>
  );
}
