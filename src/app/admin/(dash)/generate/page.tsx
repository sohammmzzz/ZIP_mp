import Link from 'next/link';
import { requireAdminPage } from '@/server/admin/guard';
import { getAdminDb } from '@/server/levels/admin-store';
import { loadSchedulerConfig } from '@/server/scheduler/config';
import { ActionForm } from '../../_components/ActionForm';
import { PageHeader, Section, btnPrimary, input, label } from '../../_components/ui';
import { generateAction } from '../../actions';

// "run now" executes model calls inside the Server Action
export const maxDuration = 300;

export default async function GeneratePage() {
  await requireAdminPage();
  const cfg = await loadSchedulerConfig(getAdminDb());
  return (
    <>
      <PageHeader
        title="Generate"
        sub={
          <>
            Creates <code>manual</code> jobs. The ticker runs manual jobs before scheduled ones. “Run now” works on them right away for up to ~3 minutes; anything left continues on the next tick. See{' '}
            <Link href="/admin/jobs?kind=manual" className="underline">
              manual jobs
            </Link>
            .
          </>
        }
      />
      <Section className="max-w-2xl">
        <ActionForm action={generateAction} className="grid grid-cols-2 gap-3 sm:grid-cols-3" pendingText="Generating… this can take a few minutes (one model call at a time).">
          <label className={label}>
            size
            <select name="size" defaultValue="6" className={input}>
              <option value="6">6×6</option>
              <option value="7">7×7</option>
              <option value="both">both</option>
            </select>
          </label>
          <label className={label}>
            difficulty
            <select name="difficulty" defaultValue="medium" className={input}>
              <option value="easy">easy</option>
              <option value="medium">medium</option>
              <option value="hard">hard</option>
              <option value="all">all three</option>
            </select>
          </label>
          <label className={label}>
            count (per job)
            <input name="count" type="number" min={1} max={20} defaultValue={1} required className={input} />
          </label>
          <label className={label}>
            mode
            <select name="mode" defaultValue={cfg.gen_mode} className={input}>
              <option value="guided">guided</option>
              <option value="freeform">freeform</option>
              <option value="mixed">mixed</option>
            </select>
          </label>
          <label className={label}>
            provider
            <select name="provider" defaultValue="auto" className={input}>
              <option value="auto">auto ({cfg.provider_order.join(' → ')})</option>
              <option value="groq">groq</option>
              <option value="nim">nim</option>
              <option value="engine">engine (no LLM)</option>
            </select>
          </label>
          <label className={label}>
            reasoning effort
            <select name="effort" defaultValue="default" className={input}>
              <option value="default">default ({cfg.reasoning_effort})</option>
              <option value="low">low</option>
              <option value="medium">medium</option>
              <option value="high">high</option>
            </select>
          </label>
          <label className="col-span-2 flex items-center gap-2 text-sm sm:col-span-3">
            <input type="checkbox" name="runNow" defaultChecked className="size-4 accent-[var(--ink)]" />
            Run now (otherwise just queue for the ticker)
          </label>
          <div className="col-span-2 sm:col-span-3">
            <button className={btnPrimary}>Create job</button>
          </div>
        </ActionForm>
      </Section>
      {cfg.frozen && <p className="mt-3 text-sm text-you-ink">The scheduler is paused: jobs are queued but won’t run until you resume.</p>}
    </>
  );
}
