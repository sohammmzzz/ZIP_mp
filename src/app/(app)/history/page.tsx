import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { HistoryScreen } from '@/components/portal/history/HistoryScreen';
import { ScreenSkeleton } from '@/components/portal/Skeleton';
import { computeStats } from '@/components/portal/lib/stats';
import { loadHistory } from '@/components/portal/server/history';
import { loadPortalSession } from '@/components/portal/server/session';
import { requireUser } from '@/server/auth/requireUser';

export const metadata: Metadata = { title: 'history' };

export default function HistoryPage() {
  return (
    <Suspense fallback={<ScreenSkeleton rows={4} />}>
      <History />
    </Suspense>
  );
}

async function History() {
  await connection(); // request-time render (the session read uses the clock)
  const ctx = await requireUser({ next: '/history' });
  const [s, h] = await Promise.all([loadPortalSession(ctx), loadHistory(ctx)]);
  const stats = computeStats(h.matches, h.rounds, s.me.id);
  const people: Record<string, { displayName: string; emoji: string }> = {};
  for (const [id, p] of Object.entries(h.people)) people[id] = { displayName: p.displayName, emoji: p.emoji };
  return (
    <HistoryScreen
      meId={s.me.id}
      myName={s.me.displayName}
      partner={s.partner ? { id: s.partner.id, displayName: s.partner.displayName, emoji: s.partner.emoji } : null}
      people={people}
      matches={h.matches}
      stats={stats}
    />
  );
}
