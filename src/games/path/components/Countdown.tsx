'use client';

import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { spring } from '@/styles/motion';
import { haptic } from '@/lib/haptics';
import { cx } from '@/components/ui/cx';
import { CanBuddy } from '@/components/brand/CanBuddy';

const CAN = 52;
/** String sag per beat (viewBox units): slack at 3, nearly straight at 1, taut on go. */
const SAG = [0, 8, 16, 26];
const STRING_SPRING = { type: 'spring', stiffness: 240, damping: 18 } as const;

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
 * 3 · 2 · 1 · go (§3.3 #8). Each Fraunces numeral grows 0.6→1 (spring.soft) and fades. Below it the
 * two cans face each other across the board; the string between them tightens with every beat and
 * snaps taut (with a little twang) on "go". Timed to `goAt`, so both players see it in sync.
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

  const isGo = phase === 'go';
  const sag = typeof phase === 'number' ? SAG[Math.min(phase, 3)] : 0;
  const stringD = `M0 10 Q100 ${10 + sag} 200 10`;

  return (
    <AnimatePresence>
      {phase !== 'done' && (
        <m.div
          className={cx('pointer-events-none absolute inset-0 z-10 flex items-center justify-center', className)}
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.2 } }}
          aria-live="assertive"
        >
          <div className="absolute inset-0 rounded-[26px] bg-bg/75 backdrop-blur-[2px]" />
          <AnimatePresence mode="wait">
            {typeof phase === 'number' ? (
              <m.span
                key={phase}
                className="relative -mt-[14%] font-display font-soft text-[112px] leading-none text-ink tabular"
                initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
                animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.18 } }}
                transition={reduce ? { duration: 0.12 } : spring.soft}
              >
                {phase}
              </m.span>
            ) : (
              <m.span
                key="go"
                className="relative -mt-[14%] font-display font-soft text-[64px] leading-none text-you-ink"
                initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={reduce ? { duration: 0.12 } : spring.pop}
              >
                go
              </m.span>
            )}
          </AnimatePresence>

          {/* the two cans face each other; the string between them pulls taut on "go" */}
          <div className="absolute inset-x-[7%] bottom-[8%] flex items-end" aria-hidden>
            <m.div
              initial={false}
              animate={reduce ? undefined : { x: isGo ? -6 : 0, rotate: isGo ? -4 : 0 }}
              transition={STRING_SPRING}
            >
              <CanBuddy who="you" size={CAN} facing="right" mood={isGo ? 'cheer' : 'thinking'} interactive={false} look={false} />
            </m.div>
            <svg viewBox="0 0 200 40" preserveAspectRatio="none" className="-mx-1 h-10 flex-1 overflow-visible" style={{ marginBottom: CAN * 0.42 - 10 }}>
              <m.path
                initial={false}
                animate={{ d: stringD }}
                transition={reduce ? { duration: 0 } : STRING_SPRING}
                fill="none"
                stroke={isGo ? 'var(--you)' : 'var(--latte)'}
                strokeWidth={2.5}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                style={{ transition: 'stroke 200ms var(--ease-standard)' }}
              />
            </svg>
            <m.div
              initial={false}
              animate={reduce ? undefined : { x: isGo ? 6 : 0, rotate: isGo ? 4 : 0 }}
              transition={STRING_SPRING}
            >
              <CanBuddy who="them" size={CAN} facing="left" mood={isGo ? 'cheer' : 'thinking'} interactive={false} look={false} />
            </m.div>
          </div>
        </m.div>
      )}
    </AnimatePresence>
  );
}
