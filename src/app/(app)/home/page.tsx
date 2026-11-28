import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { HomeScreen, type LastRace } from '@/components/portal/home/HomeScreen';
import { ScreenSkeleton } from '@/components/portal/Skeleton';
import { viewMatch } from '@/components/portal/lib/stats';
import { loadLastMatch } from '@/components/portal/server/history';
import { loadPortalSession } from '@/components/portal/server/session';
import { requireUser } from '@/server/auth/requireUser';

export const metadata: Metadata = { title: 'home' };

export default function HomePage() {
  return (
    <Suspense fallback={<ScreenSkeleton rows={2} />}>
      <Home />
    </Suspense>
  );
}

async function Home() {
  await connection(); // request-time render (the session read uses the clock)
  const ctx = await requireUser({ next: '/home' });
  const [s, last] = await Promise.all([loadPortalSession(ctx), loadLastMatch(ctx).catch(() => null)]);
  let lastRace: LastRace | null = null;
  if (last) {
    const v = viewMatch(last.match, s.me.id);
    lastRace = {
      id: v.id,
      myScore: v.myScore,
      theirScore: v.theirScore,
      outcome: v.outcome,
      label: v.label,
      theirName: last.people[v.opponentId]?.displayName ?? 'them',
    };
  }
  return (
    <HomeScreen
      me={{ id: s.me.id, displayName: s.me.displayName, emoji: s.me.emoji, timezone: s.me.timezone }}
      partner={s.partner ? { id: s.partner.id, displayName: s.partner.displayName, emoji: s.partner.emoji, timezone: s.partner.timezone, lastSeenAt: s.partner.lastSeenAt } : null}
      invite={s.invite}
      lastRace={lastRace}
    />
  );
}
