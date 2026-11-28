'use client';

import { m, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';
import { t } from '@/styles/motion';

/** Pages fade in while rising 4px (§3.3 #17). Opacity-only under reduced motion. */
export function PageTransition({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <m.div
      className={className}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 4 }}
      animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0 }}
      transition={t.base}
    >
      {children}
    </m.div>
  );
}
