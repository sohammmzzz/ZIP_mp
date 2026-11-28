'use client';

import { m } from 'motion/react';
import { useEffect } from 'react';
import { KNOT_PATH } from '@/components/brand/Can';
import { haptic } from '@/lib/haptics';
import { markInstallEligible } from '@/lib/pwa';
import { clink } from './lib/clink';
import { useCalmMotion } from './MotionPrefs';

/**
 * The one-time "strings connected" moment (§3.3 #14): two dots on either side, a string draws
 * between them, a tiny knot ties in the middle and a soft clink plays (if sound is on). ~900ms.
 */
export function StringsConnected({ myEmoji, theirEmoji, theirName }: { myEmoji: string; theirEmoji: string; theirName: string }) {
  const calm = useCalmMotion();
  useEffect(() => {
    markInstallEligible();
    const id = setTimeout(
      () => {
        haptic('success');
        clink();
      },
      calm ? 0 : 820,
    );
    return () => clearTimeout(id);
  }, [calm]);

  const draw = calm ? { duration: 0 } : { duration: 0.7, delay: 0.15, ease: [0.2, 0, 0, 1] as [number, number, number, number] };

  return (
    <div className="flex flex-col items-center text-center" role="status" aria-live="polite">
      <div className="relative w-full max-w-[340px]">
        <svg viewBox="0 0 300 120" className="w-full overflow-visible" fill="none" aria-hidden>
          <m.path
            d="M48 64 C110 86 190 86 252 64"
            stroke="var(--ink)"
            strokeWidth={2.4}
            strokeLinecap="round"
            initial={{ pathLength: calm ? 1 : 0 }}
            animate={{ pathLength: 1 }}
            transition={draw}
          />
          <m.circle cx={48} cy={64} r={9} fill="var(--you)" initial={calm ? false : { scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 18 }} />
          <m.circle cx={252} cy={64} r={9} fill="var(--them)" initial={calm ? false : { scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 18, delay: 0.08 }} />
          <g transform="translate(150 80.5)">
            <m.path
              d={KNOT_PATH}
              transform="scale(1.5)"
              stroke="var(--you)"
              strokeWidth={1.9}
              strokeLinejoin="round"
              fill="var(--bg)"
              initial={calm ? false : { pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={calm ? { duration: 0 } : { duration: 0.3, delay: 0.75 }}
            />
          </g>
        </svg>
        <span className="absolute left-[16%] top-[2%] -translate-x-1/2 text-[30px]" aria-hidden>
          {myEmoji}
        </span>
        <span className="absolute left-[84%] top-[2%] -translate-x-1/2 text-[30px]" aria-hidden>
          {theirEmoji}
        </span>
      </div>
      <m.h2
        className="mt-4 font-display font-soft text-[32px] leading-tight text-ink"
        initial={calm ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.36, delay: calm ? 0 : 0.85 }}
      >
        strings connected
      </m.h2>
      <m.p
        className="mt-2 max-w-[30ch] text-[16px] text-muted"
        initial={calm ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.36, delay: calm ? 0 : 1 }}
      >
        you and {theirName} are a pair now. two cans, one string.
      </m.p>
    </div>
  );
}
