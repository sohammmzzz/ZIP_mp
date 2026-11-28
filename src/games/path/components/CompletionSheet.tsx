'use client';

import { m, useReducedMotion } from 'motion/react';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { CanBuddy } from '@/components/brand/CanBuddy';
import { formatMs } from './Timer';
import { Trophy } from './Trophy';

export interface CompletionSheetProps {
  open: boolean;
  onClose: () => void;
  timeMs: number;
  backtracks: number;
  hintsUsed: number;
  /** Previous best for this size/difficulty, if known. */
  bestMs?: number | null;
  onNext?: () => void;
  nextLabel?: string;
  /** e.g. "7×7 · medium · M7-0042" */
  subtitle?: string;
}

export function CompletionSheet({ open, onClose, timeMs, backtracks, hintsUsed, bestMs, onNext, nextLabel = 'another one', subtitle }: CompletionSheetProps) {
  const reduce = useReducedMotion();
  const flawless = backtracks === 0 && hintsUsed === 0;
  const newBest = bestMs != null && timeMs < bestMs;
  const title = flawless ? 'flawless ✦' : 'solved ✦';
  return (
    <Sheet open={open} onClose={onClose} title={title} description={subtitle}>
      <div className="flex flex-col items-center pb-3 pt-1">
        <m.div
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={reduce ? { duration: 0.2 } : { type: 'spring', stiffness: 220, damping: 18 }}
        >
          <CanBuddy who="you" size={76} mood="cheer" facing="right" label="your can, cheering" />
        </m.div>
        <m.div
          className="zip-clock mt-3 font-mono text-[44px] leading-none tracking-tight text-you-ink tabular is-you"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.32, 0.72, 0, 1], delay: 0.15 }}
        >
          <span className="zip-clock-hand" aria-hidden />
          {formatMs(timeMs)}
        </m.div>
        {bestMs != null && (
          <m.p
            className={cx(
              'mt-3 flex items-center gap-2 rounded-full px-3 py-1.5 text-[14px]',
              newBest ? 'bg-butter/45 text-ink' : 'bg-surface-2 text-muted',
            )}
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={reduce ? { duration: 0.2, delay: 0.3 } : { type: 'spring', stiffness: 260, damping: 16, delay: 0.35 }}
          >
            <Trophy size={22} empty={!newBest} />
            {newBest ? <>new personal best · was {formatMs(bestMs)}</> : <>your best · {formatMs(bestMs)}</>}
          </m.p>
        )}
        {bestMs == null && (
          <p className="mt-3 flex items-center gap-2 text-[14px] text-ink">
            <Trophy size={22} /> first one on the shelf
          </p>
        )}
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-2">
        <div className="rounded-2xl bg-surface-2 px-4 py-3">
          <dt className="text-[13px] text-muted">backtracks</dt>
          <dd className="font-display font-soft text-[24px] text-ink tabular">{backtracks}</dd>
        </div>
        <div className="rounded-2xl bg-surface-2 px-4 py-3">
          <dt className="text-[13px] text-muted">hints</dt>
          <dd className="font-display font-soft text-[24px] text-ink tabular">{hintsUsed}</dd>
        </div>
      </dl>
      <p className="mt-3 text-center text-[14px] text-muted">
        {flawless ? 'not a single step back. tidy.' : backtracks <= 2 ? 'one line, every square. nicely done.' : 'wiggly lines count too.'}
      </p>
      <div className="mt-5 flex flex-col gap-2">
        {onNext && (
          <Button size="lg" block onClick={onNext} iconRight="arrow-right">
            {nextLabel}
          </Button>
        )}
        <Button size="lg" block variant="ghost" onClick={onClose}>
          look at it a bit
        </Button>
      </div>
    </Sheet>
  );
}
