'use client';

import { useState, type ReactNode } from 'react';
import { Button, IconButton } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { cx } from '@/components/ui/cx';
import { haptic } from '@/lib/haptics';

export interface ControlsProps {
  onUndo: () => void;
  onReset: () => void;
  /** Omit to hide the hint button. */
  onHint?: () => void;
  canUndo: boolean;
  /** Current path length: Reset asks for confirmation above `confirmResetOver` cells. */
  pathLength: number;
  confirmResetOver?: number;
  /** e.g. "+15s" in races. */
  hintBadge?: ReactNode;
  hintDisabled?: boolean;
  disabled?: boolean;
  /** Extra quiet element in the row (e.g. "give up (no judgment)"). */
  extra?: ReactNode;
  className?: string;
}

/** Thumb row: [↶ undo] [⟲ reset] [💡 hint], 56px tactile keycaps (a lip that presses in + a haptic). */
export function Controls({
  onUndo,
  onReset,
  onHint,
  canUndo,
  pathLength,
  confirmResetOver = 10,
  hintBadge,
  hintDisabled,
  disabled,
  extra,
  className,
}: ControlsProps) {
  const [confirm, setConfirm] = useState(false);
  const reset = () => {
    if (pathLength > confirmResetOver) setConfirm(true);
    else onReset();
  };
  return (
    <div className={cx('flex flex-col items-center gap-2', className)}>
      <div className="flex items-center justify-center gap-6">
        <div className="flex flex-col items-center gap-1">
          <IconButton icon="undo" label="undo" className="zip-key" onClick={() => { haptic('press'); onUndo(); }} disabled={disabled || !canUndo} />
          <span className="text-[12px] lowercase tracking-wide text-muted">undo</span>
        </div>
        <div className="flex flex-col items-center gap-1">
          <IconButton icon="reset" label="reset" className="zip-key" onClick={() => { haptic('press'); reset(); }} disabled={disabled || pathLength === 0} />
          <span className="text-[12px] lowercase tracking-wide text-muted">reset</span>
        </div>
        {onHint && (
          <div className="flex flex-col items-center gap-1">
            <IconButton icon="hint" label="hint" className="zip-key" onClick={() => { haptic('press'); onHint(); }} disabled={disabled || hintDisabled} badge={hintBadge} />
            <span className="text-[12px] lowercase tracking-wide text-muted">hint</span>
          </div>
        )}
      </div>
      {extra}
      <Sheet open={confirm} onClose={() => setConfirm(false)} title="start this one over?" description="your line goes back to 1. the clock keeps running.">
        <div className="mt-4 flex flex-col gap-2">
          <Button
            size="lg"
            block
            onClick={() => {
              setConfirm(false);
              onReset();
            }}
          >
            start over
          </Button>
          <Button size="lg" block variant="ghost" onClick={() => setConfirm(false)}>
            keep my line
          </Button>
        </div>
      </Sheet>
    </div>
  );
}
