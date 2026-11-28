import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdminPage } from '@/server/admin/guard';
import { getAdminDb } from '@/server/levels/admin-store';
import { getLevel } from '@/server/admin/data';
import { ActionForm } from '../../../_components/ActionForm';
import { LevelPreview } from '../../../_components/LevelPreview';
import { AttemptsTable } from '../../../_components/AttemptsTable';
import { Badge, PageHeader, Section, btn, btnDanger, fmtDate, fmtNum, statusTone } from '../../../_components/ui';
import { levelsAction } from '../../../actions';

export default async function LevelDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await getLevel(getAdminDb(), id);
  if (!data) notFound();
  const { level: l, usedInRounds, attempts } = data;
  const m = l.metrics;
  const rows: Array<[string, React.ReactNode]> = [
    ['Status', <Badge key="s" tone={statusTone(l.status)}>{l.status}</Badge>],
    ['Bucket', `${l.difficulty} · ${l.size}×${l.size}`],
    ['Score / band', m ? `${m.score} · rated ${m.band}` : '—'],
    ['Checkpoints / walls / turns', m ? `${m.checkpoints} / ${m.walls} / ${m.turns}` : '—'],
    ['Logic ratio / guesses', m ? `${Math.round(m.logicRatio * 100)}% / ${m.guesses}` : '—'],
    ['Source', l.source],
    ['Provider / model', `${l.provider ?? '—'} · ${l.model ?? '—'}`],
    ['Prompt / mode', `${l.prompt_version ?? '—'} · ${l.gen_mode ?? '—'}`],
    ['Attempts / tokens', `${l.attempts ?? '—'} · ${fmtNum(l.total_tokens)}`],
    ['Repairs', Array.isArray(l.repairs) && l.repairs.length ? <code key="r" className="text-xs">{JSON.stringify(l.repairs)}</code> : 'none'],
    ['Plays / match rounds', `${l.play_count} · ${usedInRounds}`],
    ['Created', fmtDate(l.created_at)],
    ['Retired', fmtDate(l.retired_at)],
    ['Hash', <code key="h" className="break-all text-xs">{l.canonical_hash}</code>],
  ];

  return (
    <>
      <PageHeader
        title={l.code}
        sub={
          <Link href="/admin/levels" className="underline">
            ← all levels
          </Link>
        }
      />
      <div className="grid gap-4 md:grid-cols-[auto_1fr]">
        <Section>
          <LevelPreview puzzle={l.puzzle} solution={l.solution} size={320} />
        </Section>
        <Section title="Details">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <ActionForm action={levelsAction} className="mt-4 flex flex-wrap gap-2">
            <input type="hidden" name="ids" value={l.id} />
            {l.status === 'active' ? (
              <button name="op" value="retire" className={btn}>
                Retire
              </button>
            ) : (
              <button name="op" value="restore" className={btn}>
                Restore
              </button>
            )}
            {usedInRounds > 0 ? (
              <span className="self-center text-xs text-muted">Used in {usedInRounds} match round(s): can only be retired.</span>
            ) : (
              <button name="op" value="delete" className={btnDanger} data-confirm={`Delete ${l.code} permanently?`}>
                Delete
              </button>
            )}
          </ActionForm>
          {l.job_run_id && (
            <p className="mt-3 text-sm">
              <Link href={`/admin/jobs/${l.job_run_id}`} className="underline">
                View the generating job →
              </Link>
            </p>
          )}
        </Section>
      </div>
      <Section title="Attempt history" className="mt-4">
        <AttemptsTable attempts={attempts} highlightLevelId={l.id} />
      </Section>
    </>
  );
}
