import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { HomeScreen, type HomeRecord, type LastRace } from '@/components/portal/home/HomeScreen';
import { ScreenSkeleton } from '@/components/portal/Skeleton';
import { computeStats, viewMatch } from '@/components/portal/lib/stats';
import { loadHistory, loadLastMatch } from '@/components/portal/server/history';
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
  const lastP = loadLastMatch(ctx).catch(() => null);
  const s = await loadPortalSession(ctx);
  const [last, h] = await Promise.all([
    lastP,
    s.partner ? loadHistory(ctx, { limit: 60 }).catch(() => null) : Promise.resolve(null),
  ]);
  let record: HomeRecord | null = null;
  if (h && s.partner) {
    const pid = s.partner.id;
    const st = computeStats(
      h.matches.filter((m) => m.createdBy === pid || m.opponentId === pid),
      [],
      s.me.id,
    );
    record = { me: st.myWins, them: st.theirWins, ties: st.ties, played: st.played, streak: st.streak };
  }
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
      record={record}
    />
  );
}
