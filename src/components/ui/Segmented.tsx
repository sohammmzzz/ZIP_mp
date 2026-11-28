'use client';

import { m } from 'motion/react';
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { haptic } from '@/lib/haptics';
import { cx } from './cx';

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
}

export interface SegmentedProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name for the group. */
  label: string;
  size?: 'md' | 'lg';
  className?: string;
}

/** The thumb glides on a spring with a whisper of overshoot, like a bead on a string. */
const THUMB = { type: 'spring', stiffness: 360, damping: 28, mass: 0.8 } as const;

/** Segmented control (radiogroup) with a sliding thumb. 44px tall by default. */
export function Segmented<T extends string>({ options, value, onChange, label, size = 'md', className }: SegmentedProps<T>) {
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  const n = options.length;
  const name = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKey = (e: KeyboardEvent) => {
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    for (let k = 1; k <= n; k++) {
      const j = (idx + dir * k + n) % n;
      if (!options[j].disabled) {
        haptic('tick');
        onChange(options[j].value);
        refs.current[j]?.focus();
        break;
      }
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKey}
      className={cx(
        'relative grid rounded-full bg-surface-2 p-1 no-select',
        'shadow-[inset_0_1px_2px_rgb(58_42_46/0.08)]',
        size === 'lg' ? 'h-[52px]' : 'h-11',
        className,
      )}
      style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
    >
      <m.span
        aria-hidden
        className="btn-gloss-card absolute bottom-1 left-1 top-1 rounded-full bg-surface ring-1 ring-line/60"
        style={{ width: `calc((100% - 8px) / ${n})` }}
        initial={false}
        animate={{ x: `${idx * 100}%` }}
        transition={THUMB}
      />
      {options.map((o, i) => {
        const selected = i === idx;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            name={name}
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            disabled={o.disabled}
            onClick={() => {
              if (!selected) haptic('tick');
              onChange(o.value);
            }}
            className={cx(
              'relative z-[1] flex items-center justify-center rounded-full px-2 text-[15px] tap transition-[color,transform] duration-150 active:scale-[0.96]',
              selected ? 'font-medium text-ink' : 'text-muted',
              o.disabled && 'opacity-40',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
