import type { ReactNode } from 'react';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { InviteToaster } from '@/components/match/InviteToaster';
import { MotionPrefs } from '@/components/portal/MotionPrefs';
import { PairNudge } from '@/components/portal/PairNudge';
import { loadPortalSession } from '@/components/portal/server/session';
import { BottomTabBar, TABBAR_HEIGHT } from '@/components/shell/BottomTabBar';
import { PresenceProvider } from '@/lib/presence';
import { requireUser } from '@/server/auth/requireUser';

/**
 * Signed-in app shell: presence on the couple channel, incoming race invites, the bottom tab bar
 * (Home · Play · Us). The session read streams in behind Suspense (Cache Components), so the
 * page itself is never held up by it.
 */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <MotionPrefs>
      {children}
      <Suspense fallback={null}>
        <SessionBits />
      </Suspense>
      <Suspense fallback={<div aria-hidden style={{ height: `calc(${TABBAR_HEIGHT}px + env(safe-area-inset-bottom))` }} />}>
        <BottomTabBar />
      </Suspense>
    </MotionPrefs>
  );
}

async function SessionBits() {
  await connection(); // request-time render (the session read uses the clock)
  const ctx = await requireUser();
  const s = await loadPortalSession(ctx);
  return (
    <>
      <PresenceProvider
        userId={s.me.id}
        partnershipId={s.partnershipId}
        partner={s.partner ? { id: s.partner.id, displayName: s.partner.displayName, emoji: s.partner.emoji, lastSeenAt: s.partner.lastSeenAt } : null}
      />
      <InviteToaster />
      {!s.partner && <PairNudge />}
    </>
  );
}
