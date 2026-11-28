import type { HTMLAttributes } from 'react';
import { cx } from './cx';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Lifts 2px on hover (desktop only). */
  interactive?: boolean;
  /** `dashed` is used for "coming soon" placeholders. */
  tone?: 'surface' | 'quiet' | 'dashed';
  padded?: boolean;
}

export function Card({ interactive, tone = 'surface', padded = true, className, ...rest }: CardProps) {
  return (
    <div
      className={cx(
        'rounded-[var(--radius-card)]',
        tone === 'surface' && 'bg-surface border border-line/70 shadow-soft',
        tone === 'quiet' && 'bg-surface-2',
        tone === 'dashed' && 'border border-dashed border-faint/70 bg-transparent',
        padded && 'p-4',
        interactive && 'hover-lift',
        className,
      )}
      {...rest}
    />
  );
}
