'use client';

import { m } from 'motion/react';
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { spring } from '@/styles/motion';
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
      className={cx('relative grid rounded-full bg-surface-2 p-1', size === 'lg' ? 'h-[52px]' : 'h-11', className)}
      style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
    >
      <m.span
        aria-hidden
        className="absolute bottom-1 left-1 top-1 rounded-full bg-surface shadow-soft"
        style={{ width: `calc((100% - 8px) / ${n})` }}
        initial={false}
        animate={{ x: `${idx * 100}%` }}
        transition={spring.snappy}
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
            onClick={() => onChange(o.value)}
            className={cx(
              'relative z-[1] flex items-center justify-center rounded-full px-2 text-[15px] tap transition-colors duration-150',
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
