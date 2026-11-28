'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { local } from '@/lib/storage';

export const ONBOARDING_SEEN_KEY = 'tincan:onboarding:seen';

/**
 * Unpaired players who never saw onboarding get one gentle hop there from /home. After that the
 * home screen's invite card does the nudging (solo always stays available).
 */
export function PairNudge() {
  const pathname = usePathname();
  const router = useRouter();
  useEffect(() => {
    if (pathname !== '/home') return;
    if (local.get<number | null>(ONBOARDING_SEEN_KEY, null)) return;
    router.replace('/onboarding');
  }, [pathname, router]);
  return null;
}
