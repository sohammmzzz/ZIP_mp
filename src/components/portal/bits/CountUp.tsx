'use client';

import { animate, m, useInView, useMotionValue, useTransform } from 'motion/react';
import { useEffect, useRef } from 'react';
import { useCalmMotion } from '../MotionPrefs';

const EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];
const int = (n: number) => String(Math.round(n));

/**
 * A number that gently counts up the first time it scrolls into view (one Motion value, no
 * re-render per frame). The real value is always available to screen readers.
 */
export function CountUp({
  value,
  format = int,
  duration = 0.9,
  delay = 0,
  className,
}: {
  value: number;
  format?: (n: number) => string;
  duration?: number;
  delay?: number;
  className?: string;
}) {
  const calm = useCalmMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: '0px 0px -8% 0px' });
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => format(v));

  useEffect(() => {
    if (calm) {
      mv.jump(value);
      return;
    }
    if (!inView) return;
    const c = animate(mv, value, { duration, delay, ease: EASE });
    return () => c.stop();
  }, [calm, inView, value, duration, delay, mv]);

  return (
    <span className={className}>
      <m.span ref={ref} aria-hidden className="tabular">
        {text}
      </m.span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
