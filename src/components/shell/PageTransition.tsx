'use client';

import { m } from 'motion/react';
import { ViewTransition, type ReactNode } from 'react';
import { useCalm } from '@/components/providers/useCalm';
import { dur, ease } from '@/styles/motion';

/**
 * Page entrance (DESIGN.md §6), same API as before.
 *
 * - The outgoing page drifts up and dissolves (React <ViewTransition exit>, CSS in shell.css;
 *   browsers without the View Transitions API just swap instantly).
 * - The incoming page settles in: a 10px rise, blur-to-sharp, on the long ease-out.
 * - A thin thread sweeps across the top as it arrives, a little blush knot at its head, then lets
 *   go. Sections inside should use <Reveal index> for their own stagger.
 *
 * Reduced motion (OS or in-app override): opacity only, no thread.
 */
export function PageTransition({ children, className }: { children: ReactNode; className?: string }) {
  const calm = useCalm();
  // The tree is the same shape in both modes (a late reduced-motion flip must not remount the page).
  return (
    <>
      <ViewTransition exit="tc-page-exit" enter="none" default="none">
        <m.div
          className={className}
          initial={calm ? { opacity: 0 } : { opacity: 0, y: 10, filter: 'blur(4px)' }}
          animate={calm ? { opacity: 1 } : { opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }}
          transition={
            calm ? { duration: dur.base } : { duration: dur.page, ease: ease.out, opacity: { duration: dur.gentle, ease: ease.out } }
          }
        >
          {children}
        </m.div>
      </ViewTransition>
      {!calm && <PageThread />}
    </>
  );
}

/** The thread that sweeps across the top of the screen as a page arrives. */
function PageThread() {
  return (
    <m.div
      aria-hidden
      className="page-thread"
      initial={{ opacity: 1 }}
      animate={{ opacity: [1, 1, 0] }}
      transition={{ duration: 1.1, times: [0, 0.7, 1], ease: 'linear' }}
    >
      <m.div
        className="page-thread__pull"
        initial={{ x: '-100%' }}
        animate={{ x: '0%' }}
        transition={{ duration: 0.85, ease: ease.out }}
      >
        <div className="page-thread__line" />
        <div className="page-thread__knot" />
      </m.div>
    </m.div>
  );
}
