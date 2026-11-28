'use client';

import { m, useReducedMotion } from 'motion/react';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { formatMs } from './Timer';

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
      <div className="flex flex-col items-center py-3">
        <m.div
          className="font-mono text-[52px] leading-none tracking-tight text-you-ink tabular"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease: [0.05, 0.7, 0.1, 1], delay: 0.1 }}
        >
          {formatMs(timeMs)}
        </m.div>
        {newBest && <p className="mt-2 text-[14px] text-ink">new personal best · was {formatMs(bestMs!)}</p>}
        {!newBest && bestMs != null && <p className="mt-2 text-[14px] text-muted">your best · {formatMs(bestMs)}</p>}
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
