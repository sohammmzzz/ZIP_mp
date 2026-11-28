import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { InviteToaster } from '@/components/match/InviteToaster';
import { MotionPrefs } from '@/components/portal/MotionPrefs';
import { loadSoloBests } from '@/components/portal/server/solo';
import { loadPortalSession } from '@/components/portal/server/session';
import { SoloScreen } from '@/components/portal/zip/SoloScreen';
import { PresenceProvider } from '@/lib/presence';
import { getUserOrNull } from '@/server/auth/requireUser';

export const metadata: Metadata = { title: 'solo · Zip' };

type SP = Promise<{ [k: string]: string | string[] | undefined }>;

function Loading() {
  return (
    <div className="flex min-h-screen-d flex-col items-center justify-center gap-4 px-6" role="status" aria-label="loading">
      <div className="aspect-square w-full max-w-[360px] rounded-[22px] bg-surface-2" />
    </div>
  );
}

/** Single-player board (public). `?size=6|7&d=easy|medium|hard` */
export default function SoloPage({ searchParams }: { searchParams: SP }) {
  return (
    <MotionPrefs>
      <Suspense fallback={<Loading />}>
        <Solo searchParams={searchParams} />
      </Suspense>
    </MotionPrefs>
  );
}

async function Solo({ searchParams }: { searchParams: SP }) {
  await connection(); // request-time render (the session read uses the clock)
  const [ctx, sp] = await Promise.all([getUserOrNull(), searchParams]);
  const size = sp.size === '7' ? 7 : 6;
  const d = sp.d === 'medium' || sp.d === 'hard' ? sp.d : 'easy';
  if (!ctx) return <SoloScreen key={`${size}-${d}`} viewer={null} size={size} difficulty={d} serverBestMs={null} />;
  const [s, bests] = await Promise.all([loadPortalSession(ctx), loadSoloBests(ctx.user.id)]);
  return (
    <>
      <PresenceProvider
        userId={s.me.id}
        partnershipId={s.partnershipId}
        partner={s.partner ? { id: s.partner.id, displayName: s.partner.displayName, emoji: s.partner.emoji, lastSeenAt: s.partner.lastSeenAt } : null}
      />
      <SoloScreen key={`${size}-${d}`} viewer={{ id: s.me.id }} size={size} difficulty={d} serverBestMs={bests[`${size}-${d}`] ?? null} />
      <InviteToaster />
    </>
  );
}
