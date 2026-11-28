import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { requireAdminPage } from '@/server/admin/guard';
import { getAdminDb } from '@/server/levels/admin-store';
import { loadSchedulerConfig } from '@/server/scheduler/config';
import { AdminNav } from '../_components/AdminNav';
import { ActionForm } from '../_components/ActionForm';
import { setFrozenAction } from '../actions';

export const metadata: Metadata = { title: 'admin', robots: { index: false, follow: false } };
// Every admin page reads the session; navigations block on the server by design.
export const instant = false;

/**
 * Admin shell. The root layout renders a 480px phone column; the admin breaks out of it with a
 * fixed full-viewport scroller so tables have room on desktop (still fine on a phone).
 * requireAdmin() runs inside Suspense (Cache Components: no cookie reads outside a boundary),
 * here for the status bar and again in every page and Server Action.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-10 overflow-y-auto bg-bg text-ink">
      <header className="sticky top-0 z-20 border-b border-line bg-bg/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 pt-3 pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link href="/admin" className="font-display text-lg">
              tincan <span className="text-muted">· admin</span>
            </Link>
            <Suspense fallback={<span className="h-9" />}>
              <StatusBar />
            </Suspense>
          </div>
          <AdminNav />
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-5 pb-16">
        <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>{children}</Suspense>
      </main>
    </div>
  );
}

async function StatusBar() {
  await requireAdminPage();
  const cfg = await loadSchedulerConfig(getAdminDb());
  const running = !cfg.frozen && cfg.generation_enabled;
  return (
    <div className="flex items-center gap-2">
      <span className="flex items-center gap-1.5 text-xs font-medium text-muted">
        <span className={`size-2 rounded-full ${cfg.frozen ? 'bg-you' : running ? 'bg-ok' : 'bg-warn'}`} />
        {cfg.frozen ? 'paused' : running ? 'scheduler running' : 'schedule off'}
      </span>
      <ActionForm action={setFrozenAction} className="flex" confirm={cfg.frozen ? undefined : 'Pause all generation and retention?'}>
        <input type="hidden" name="frozen" value={cfg.frozen ? 'false' : 'true'} />
        <button type="submit" className={`h-8 rounded-full px-3 text-xs font-semibold ${cfg.frozen ? 'bg-ok text-white' : 'bg-ink text-bg'}`}>
          {cfg.frozen ? '▶ Resume' : '⏸ Pause all'}
        </button>
      </ActionForm>
    </div>
  );
}
