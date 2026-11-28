'use client';

import { m } from 'motion/react';
import { useEffect, useState } from 'react';
import { CanPair, type CanMood } from '@/components/brand/CanBuddy';
import { haptic } from '@/lib/haptics';
import { markInstallEligible } from '@/lib/pwa';
import { clink } from './lib/clink';
import { useCalmMotion } from './MotionPrefs';

/**
 * The one-time "strings connected" moment (§3.3 #14): the two can characters stand on a slack
 * string, then it pulls taut, a heart knot ties in the middle, both cans light up, and a soft clink
 * plays (if sound is on). ~900ms. Each person's emoji floats above their can.
 */
export function StringsConnected({ myEmoji, theirEmoji, theirName }: { myEmoji: string; theirEmoji: string; theirName: string }) {
  const calm = useCalmMotion();
  const [tied, setTied] = useState(false);
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    markInstallEligible();
    const tie = setTimeout(
      () => {
        setTied(true);
        haptic('success');
        clink();
      },
      calm ? 0 : 820,
    );
    const settle = setTimeout(() => setSettled(true), calm ? 0 : 2400);
    return () => {
      clearTimeout(tie);
      clearTimeout(settle);
    };
  }, [calm]);

  const mood: CanMood = !tied ? 'idle' : settled ? 'happy' : 'love';

  return (
    <div className="flex flex-col items-center text-center" role="status" aria-live="polite">
      <div className="relative w-full max-w-[340px]">
        <CanPair
          width={340}
          className="h-auto w-full"
          moodYou={tied ? mood : 'thinking'}
          moodThem={mood}
          tension={tied ? 0.8 : 0}
          knot={tied}
          label={`your can and ${theirName}'s can, tied together`}
        />
        <m.span
          className="pointer-events-none absolute left-[17.7%] top-[2%] -translate-x-1/2 text-[26px]"
          aria-hidden
          initial={calm ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.32, 0.72, 0, 1] }}
        >
          {myEmoji}
        </m.span>
        <m.span
          className="pointer-events-none absolute left-[82.3%] top-[2%] -translate-x-1/2 text-[26px]"
          aria-hidden
          initial={calm ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.08, ease: [0.32, 0.72, 0, 1] }}
        >
          {theirEmoji}
        </m.span>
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
