'use client';

import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { spring } from '@/styles/motion';
import { haptic } from '@/lib/haptics';
import { cx } from '@/components/ui/cx';

export interface CountdownProps {
  /** When "go" happens, in the `now()` domain (use serverNow for races). */
  goAt: number;
  now?: () => number;
  /** Fired at "go" (unlock the board here). */
  onGo?: () => void;
  /** Fired when the overlay has finished animating out. */
  onDone?: () => void;
  /** Number of digits (default 3). */
  from?: number;
  className?: string;
}

/**
 * 3 · 2 · 1 · go (§3.3 #8). Each Fraunces numeral grows 0.6→1 (spring.soft) and fades;
 * "go" becomes a line drawing across. Timed to `goAt`, so both players see it in sync.
 * Place it over the board (absolute inset-0 container).
 */
export function Countdown({ goAt, now = Date.now, onGo, onDone, from = 3, className }: CountdownProps) {
  const reduce = useReducedMotion();
  const [phase, setPhase] = useState<number | 'go' | 'done'>(() => {
    const left = goAt - now();
    return left <= 0 ? 'go' : Math.min(from, Math.ceil(left / 1000));
  });
  const nowRef = useRef(now);
  const cbs = useRef({ onGo, onDone });
  useEffect(() => {
    nowRef.current = now;
    cbs.current = { onGo, onDone };
  });

  useEffect(() => {
    let raf = 0;
    let last: number | 'go' | null = null;
    let fired = false;
    const tick = () => {
      const left = goAt - nowRef.current();
      const p: number | 'go' = left <= 0 ? 'go' : Math.min(from, Math.ceil(left / 1000));
      if (p !== last) {
        last = p;
        setPhase(p);
        if (p === 'go') {
          if (!fired) {
            fired = true;
            haptic('checkpoint');
            cbs.current.onGo?.();
          }
          setTimeout(() => {
            setPhase('done');
            cbs.current.onDone?.();
          }, 650);
          return;
        }
        haptic('tick');
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [goAt, from]);

  return (
    <AnimatePresence>
      {phase !== 'done' && (
        <m.div
          className={cx('pointer-events-none absolute inset-0 z-10 flex items-center justify-center', className)}
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.2 } }}
          aria-live="assertive"
        >
          <div className="absolute inset-0 rounded-[26px] bg-bg/70 backdrop-blur-[2px]" />
          <AnimatePresence mode="wait">
            {typeof phase === 'number' ? (
              <m.span
                key={phase}
                className="relative font-display font-soft text-[112px] leading-none text-ink tabular"
                initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
                animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.18 } }}
                transition={reduce ? { duration: 0.12 } : spring.soft}
              >
                {phase}
              </m.span>
            ) : (
              <m.div key="go" className="relative flex w-3/4 flex-col items-center gap-3">
                <m.span
                  className="font-display font-soft text-[56px] leading-none text-you-ink"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.12 }}
                >
                  go
                </m.span>
                <svg viewBox="0 0 200 8" className="w-full overflow-visible" aria-hidden>
                  <m.path
                    d="M4 4 C60 1 140 7 196 4"
                    stroke="var(--you)"
                    strokeWidth={4}
                    strokeLinecap="round"
                    fill="none"
                    initial={{ pathLength: reduce ? 1 : 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.4, ease: [0.2, 0, 0, 1] }}
                  />
                </svg>
              </m.div>
            )}
          </AnimatePresence>
        </m.div>
      )}
    </AnimatePresence>
  );
}
