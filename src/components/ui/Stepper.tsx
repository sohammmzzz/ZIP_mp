'use client';

import { AnimatePresence, m } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useCalm } from '@/components/providers/useCalm';
import { haptic } from '@/lib/haptics';
import { ease } from '@/styles/motion';
import { cx } from './cx';
import { Icon } from './Icon';

export interface StepperProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Accessible label, e.g. "rounds". */
  label: string;
  /** Unit shown under the number, e.g. "rounds". */
  unit?: (n: number) => string;
  className?: string;
}

/**
 * Number stepper for the rounds count (3–99 custom; presets elsewhere). The number itself is
 * tappable and becomes a numeric input (keypad on phones).
 */
export function Stepper({ value, onChange, min = 1, max = 99, step = 1, label, unit, className }: StepperProps) {
  const reduce = useCalm();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(value));
  const [dir, setDir] = useState(1);
  const inputRef = useRef<HTMLInputElement>(null);
  const clamp = (n: number) => Math.min(max, Math.max(min, n));

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  const set = (n: number) => {
    const c = clamp(n);
    setDir(c >= value ? 1 : -1);
    if (c !== value) {
      haptic('tick');
      onChange(c);
    } else haptic('blocked');
  };

  const commit = () => {
    const n = parseInt(draft, 10);
    if (Number.isFinite(n)) set(n);
    setEditing(false);
  };

  return (
    <div className={cx('flex items-center justify-between gap-3 rounded-[24px] bg-surface-2 p-1.5 shadow-[inset_0_1px_2px_rgb(58_42_46/0.08)]', className)} role="group" aria-label={label}>
      <button
        type="button"
        onClick={() => set(value - step)}
        disabled={value <= min}
        aria-label={`fewer ${label}`}
        className="press btn-gloss-card flex size-12 items-center justify-center rounded-full bg-surface text-ink ring-1 ring-line/60 tap no-select active:scale-90 disabled:opacity-35"
      >
        <Icon name="minus" size={20} />
      </button>
      <div className="relative flex h-12 min-w-20 flex-1 flex-col items-center justify-center overflow-hidden">
        {editing ? (
          <input
            ref={inputRef}
            inputMode="numeric"
            pattern="[0-9]*"
            enterKeyHint="done"
            aria-label={label}
            value={draft}
            onChange={(e) => setDraft(e.target.value.replace(/\D/g, '').slice(0, 3))}
            onBlur={commit}
            onKeyDown={(e) => e.key === 'Enter' && commit()}
            className="w-20 rounded-xl bg-surface text-center font-display font-soft text-[28px] text-ink caret-you outline-none ring-2 ring-you/40 tabular"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraft(String(value));
              setEditing(true);
            }}
            className="flex flex-col items-center tap"
            aria-label={`${value} ${label}, tap to type`}
          >
            <span className="relative block h-[30px] w-16 overflow-hidden">
              <AnimatePresence initial={false} custom={dir}>
                <m.span
                  key={value}
                  className="absolute inset-0 text-center font-display font-soft text-[28px] leading-[30px] text-ink tabular"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 16 * dir, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, y: -16 * dir, scale: 0.9 }}
                  transition={reduce ? { duration: 0.12 } : { type: 'spring', stiffness: 420, damping: 26, opacity: { duration: 0.12, ease: ease.out } }}
                >
                  {value}
                </m.span>
              </AnimatePresence>
            </span>
            {unit && <span className="text-[12px] text-muted">{unit(value)}</span>}
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={() => set(value + step)}
        disabled={value >= max}
        aria-label={`more ${label}`}
        className="press btn-gloss-card flex size-12 items-center justify-center rounded-full bg-surface text-ink ring-1 ring-line/60 tap no-select active:scale-90 disabled:opacity-35"
      >
        <Icon name="plus" size={20} />
      </button>
    </div>
  );
}
