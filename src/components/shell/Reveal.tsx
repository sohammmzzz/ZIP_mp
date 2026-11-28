'use client';

import { m, useInView, type TargetAndTransition, type Transition } from 'motion/react';
import { useRef, type ReactNode } from 'react';
import { useCalm } from '@/components/providers/useCalm';
import { STAGGER_STEP, dur, ease, spring } from '@/styles/motion';
import { cx } from '@/components/ui/cx';

/**
 * Staggered entrance for page sections (DESIGN.md §6). Wrap each section of a page:
 *
 *   <Reveal index={0} kind="pop"><Hero /></Reveal>
 *   <Reveal index={1}><h2>…</h2></Reveal>
 *   <Reveal index={2} kind="unfurl"><Card>…</Card></Reveal>
 *
 * - `rise` (default): settles in from 14px below, blur-to-sharp.
 * - `unfurl`: cards and lists. Revealed left-to-right like a string being pulled across, with a
 *   thin latte thread leading the edge and the content fading in behind it.
 * - `pop`: hero objects. A spring scale from 0.86.
 *
 * Delay = `index × 60ms` (+ `delay` seconds). Plays once, when the section first scrolls into
 * view (on mount for anything already on screen). Reduced motion: a short opacity fade only.
 *
 * The in-view check always watches the outer, unclipped wrapper: a zero-width clip-path on the
 * observed element itself means it is never reported visible (and would never play).
 */
export interface RevealProps {
  children: ReactNode;
  index?: number;
  className?: string;
  /** 'rise' (default) | 'unfurl' | 'pop' */
  kind?: 'rise' | 'unfurl' | 'pop';
  /** Extra delay in seconds, added to the index stagger. */
  delay?: number;
  /** Render as a different element (e.g. 'li', 'section'). Default 'div'. */
  as?: 'div' | 'li' | 'section' | 'header' | 'footer';
}

const VIEWPORT = { once: true, amount: 0.12, margin: '0px 0px -6% 0px' } as const;

type Pose = { from: TargetAndTransition; to: TargetAndTransition; tr: Transition };

export function Reveal({ children, index = 0, className, kind = 'rise', delay = 0, as = 'div' }: RevealProps) {
  const calm = useCalm();
  const wait = Math.min(0.72, Math.max(0, index) * STAGGER_STEP) + delay;
  const M = m[as];
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, VIEWPORT);

  // NB: the element tree is identical whether or not motion is calm (only the poses change), so a
  // late reduced-motion flip never remounts the page's content.
  const fade: Pose = {
    from: { opacity: 0 },
    to: { opacity: 1 },
    tr: { duration: dur.base, delay: Math.min(wait, 0.2) },
  };

  if (kind === 'unfurl') {
    // Same units on both ends so the clip interpolates; the -40% end means "no clip" (shadows show).
    // transitionEnd drops the clip so nothing lingers that could trap fixed children.
    const clip: Pose = calm
      ? fade
      : {
          from: { clipPath: 'inset(-40% 100% -40% -40%)' },
          to: { clipPath: 'inset(-40% -40% -40% -40%)', transitionEnd: { clipPath: 'none' } },
          tr: { duration: 0.78, ease: ease.out, delay: wait },
        };
    const inner: Pose = calm
      ? { from: { opacity: 1 }, to: { opacity: 1 }, tr: { duration: 0 } }
      : {
          from: { opacity: 0, x: -10 },
          to: { opacity: 1, x: 0 },
          tr: { duration: dur.page, ease: ease.out, delay: wait + 0.08 },
        };
    return (
      <M ref={ref as never} className={cx('relative', className)}>
        <m.div initial={clip.from} animate={inView ? clip.to : clip.from} transition={clip.tr}>
          <m.div initial={inner.from} animate={inView ? inner.to : inner.from} transition={inner.tr}>
            {children}
          </m.div>
        </m.div>
        {/* the thread being pulled: draws along the bottom edge, then lets go */}
        <m.span
          aria-hidden
          className="pointer-events-none absolute -bottom-px left-3 right-3 h-[1.5px] origin-left rounded-full bg-latte"
          initial={{ scaleX: 0, opacity: calm ? 0 : 0.55 }}
          animate={inView ? (calm ? { opacity: 0 } : { scaleX: [0, 1, 1], opacity: [0.55, 0.55, 0] }) : undefined}
          transition={{ duration: 1.05, ease: ease.out, times: [0, 0.62, 1], delay: wait }}
        />
      </M>
    );
  }

  const poses: Record<'rise' | 'pop', Pose> = {
    rise: {
      from: { opacity: 0, y: 14, filter: 'blur(5px)' },
      to: { opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } },
      tr: { duration: dur.page, ease: ease.out, delay: wait },
    },
    pop: {
      from: { opacity: 0, scale: 0.86, y: 6 },
      to: { opacity: 1, scale: 1, y: 0 },
      tr: { ...spring.hero, delay: wait, opacity: { duration: dur.gentle, ease: ease.out, delay: wait } },
    },
  };
  const v = calm ? fade : poses[kind];

  // rise/pop only nudge the element (≤14px) and fade it, which never hides its box from the observer.
  return (
    <M ref={ref as never} className={className} initial={v.from} animate={inView ? v.to : v.from} transition={v.tr}>
      {children}
    </M>
  );
}
