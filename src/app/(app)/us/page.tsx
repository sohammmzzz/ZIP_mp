import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { ScreenSkeleton } from '@/components/portal/Skeleton';
import { UsScreen } from '@/components/portal/UsScreen';
import { computeStats } from '@/components/portal/lib/stats';
import { loadHistory } from '@/components/portal/server/history';
import { loadPortalSession } from '@/components/portal/server/session';
import { countSoloRuns } from '@/components/portal/server/solo';
import { requireUser } from '@/server/auth/requireUser';

export const metadata: Metadata = { title: 'us' };

export default function UsPage() {
  return (
    <Suspense fallback={<ScreenSkeleton rows={3} />}>
      <Us />
    </Suspense>
  );
}

async function Us() {
  await connection(); // request-time render (the session read uses the clock)
  const ctx = await requireUser({ next: '/us' });
  const s = await loadPortalSession(ctx);
  const [h, solo] = await Promise.all([s.partner ? loadHistory(ctx, { limit: 200 }).catch(() => null) : Promise.resolve(null), countSoloRuns(ctx.user.id)]);
  let record: { me: number; them: number; ties: number; played: number } | null = null;
  if (h && s.partner) {
    const withThem = h.matches.filter((m) => m.createdBy === s.partner!.id || m.opponentId === s.partner!.id);
    const st = computeStats(withThem, [], s.me.id);
    record = { me: st.myWins, them: st.theirWins, ties: st.ties, played: st.played };
  }
  return (
    <UsScreen
      me={{ id: s.me.id, displayName: s.me.displayName, emoji: s.me.emoji, timezone: s.me.timezone }}
      partner={s.partner && s.partnershipId ? { id: s.partner.id, displayName: s.partner.displayName, emoji: s.partner.emoji, timezone: s.partner.timezone, lastSeenAt: s.partner.lastSeenAt } : null}
      pairedAt={s.pairedAt}
      invite={s.invite}
      record={record}
      soloSolved={solo}
    />
  );
}
