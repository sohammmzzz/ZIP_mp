import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { ButtonLink } from '@/components/ui/Button';
import { MatchDetail } from '@/components/portal/history/MatchDetail';
import { ScreenSkeleton } from '@/components/portal/Skeleton';
import { loadMatchDetail } from '@/components/portal/server/history';
import { loadPortalSession } from '@/components/portal/server/session';
import { requireUser } from '@/server/auth/requireUser';

export const metadata: Metadata = { title: 'race' };

type Params = Promise<{ matchId: string }>;

export default function MatchHistoryPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<ScreenSkeleton rows={3} />}>
      <Detail params={params} />
    </Suspense>
  );
}

async function Detail({ params }: { params: Params }) {
  await connection(); // request-time render (the session read uses the clock)
  const { matchId } = await params;
  const ctx = await requireUser({ next: `/history/${matchId}` });
  const [s, d] = await Promise.all([loadPortalSession(ctx), loadMatchDetail(ctx, matchId)]);
  if (!d) {
    return (
      <div className="flex min-h-screen-d flex-col items-center justify-center gap-3 px-6 text-center">
        <span className="text-[38px]" aria-hidden>
          🪡
        </span>
        <h1 className="font-display font-soft text-[24px] text-ink">that race wandered off</h1>
        <p className="text-[15px] text-muted">we couldn&apos;t find it. it may belong to someone else.</p>
        <ButtonLink href="/history" size="lg" block variant="secondary" className="mt-4">
          back to history
        </ButtonLink>
      </div>
    );
  }
  const theirId = d.match.createdBy === s.me.id ? d.match.opponentId : d.match.createdBy;
  const them = d.people[theirId] ?? { displayName: 'them', emoji: '🌷' };
  return (
    <MatchDetail
      meId={s.me.id}
      me={{ displayName: s.me.displayName, emoji: s.me.emoji }}
      them={{ displayName: them.displayName, emoji: them.emoji }}
      match={d.match}
      rounds={d.rounds}
      canRematch={!!s.partner && s.partner.id === theirId && !!s.partnershipId}
    />
  );
}
