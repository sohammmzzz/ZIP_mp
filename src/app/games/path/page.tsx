import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { InviteToaster } from '@/components/match/InviteToaster';
import { MotionPrefs } from '@/components/portal/MotionPrefs';
import { loadSoloBests } from '@/components/portal/server/solo';
import { loadPortalSession } from '@/components/portal/server/session';
import { ZipHome } from '@/components/portal/zip/ZipHome';
import { BottomTabBar } from '@/components/shell/BottomTabBar';
import { PresenceProvider } from '@/lib/presence';
import { getUserOrNull } from '@/server/auth/requireUser';

export const metadata: Metadata = { title: 'Zip' };

type SP = Promise<{ [k: string]: string | string[] | undefined }>;

/** Zip home: public (solo), richer when signed in (race your person, bests, tab bar). */
export default function ZipHomePage({ searchParams }: { searchParams: SP }) {
  return (
    <MotionPrefs>
      <Suspense fallback={<ZipHome viewer={null} partner={null} bests={{}} pending />}>
        <ZipData searchParams={searchParams} />
      </Suspense>
    </MotionPrefs>
  );
}

async function ZipData({ searchParams }: { searchParams: SP }) {
  await connection(); // request-time render (the session read uses the clock)
  const [ctx, sp] = await Promise.all([getUserOrNull(), searchParams]);
  const quick = sp.quick === '1';
  if (!ctx) return <ZipHome viewer={null} partner={null} bests={{}} quick={quick} />;
  const [s, bests] = await Promise.all([loadPortalSession(ctx), loadSoloBests(ctx.user.id)]);
  const partner = s.partner
    ? { id: s.partner.id, displayName: s.partner.displayName, emoji: s.partner.emoji, timezone: s.partner.timezone, lastSeenAt: s.partner.lastSeenAt }
    : null;
  return (
    <>
      <PresenceProvider userId={s.me.id} partnershipId={s.partnershipId} partner={partner} />
      <ZipHome viewer={{ id: s.me.id, displayName: s.me.displayName }} partner={s.partnershipId ? partner : null} bests={bests} quick={quick} />
      <InviteToaster />
      <BottomTabBar />
    </>
  );
}
