import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { SettingsScreen } from '@/components/portal/settings/SettingsScreen';
import { ScreenSkeleton } from '@/components/portal/Skeleton';
import { loadPortalSession } from '@/components/portal/server/session';
import { requireUser } from '@/server/auth/requireUser';

export const metadata: Metadata = { title: 'settings' };

export default function SettingsPage() {
  return (
    <Suspense fallback={<ScreenSkeleton rows={4} />}>
      <Settings />
    </Suspense>
  );
}

async function Settings() {
  await connection(); // request-time render (the session read uses the clock)
  const ctx = await requireUser({ next: '/settings' });
  const s = await loadPortalSession(ctx);
  return (
    <SettingsScreen
      me={{ username: s.me.username, displayName: s.me.displayName, emoji: s.me.emoji, timezone: s.me.timezone }}
      partner={s.partner && s.partnershipId ? { displayName: s.partner.displayName, emoji: s.partner.emoji } : null}
      pairedAt={s.pairedAt}
    />
  );
}
