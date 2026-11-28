import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { OnboardingFlow } from '@/components/portal/onboarding/OnboardingFlow';
import { ScreenSkeleton } from '@/components/portal/Skeleton';
import { loadPortalSession } from '@/components/portal/server/session';
import { requireUser } from '@/server/auth/requireUser';

export const metadata: Metadata = { title: 'welcome' };

type SP = Promise<{ [k: string]: string | string[] | undefined }>;

export default function OnboardingPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<ScreenSkeleton rows={2} />}>
      <Onboarding searchParams={searchParams} />
    </Suspense>
  );
}

async function Onboarding({ searchParams }: { searchParams: SP }) {
  await connection(); // request-time render (the session read uses the clock)
  const ctx = await requireUser({ next: '/onboarding' });
  const [s, sp] = await Promise.all([loadPortalSession(ctx), searchParams]);
  const { me, partner, invite } = s;
  return (
    <OnboardingFlow
      me={{ id: me.id, displayName: me.displayName, emoji: me.emoji, timezone: me.timezone }}
      partner={partner ? { id: partner.id, username: partner.username, displayName: partner.displayName, emoji: partner.emoji, timezone: partner.timezone } : null}
      invite={invite}
      joined={sp.joined === '1'}
      withCode={sp.code === '1'}
    />
  );
}
