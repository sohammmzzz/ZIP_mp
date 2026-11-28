import type { HTMLAttributes } from 'react';
import { cx } from './cx';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Lifts 2px on hover (desktop only) and squashes a touch on press. */
  interactive?: boolean;
  /**
   * `surface` (default): cream with a hairline and a warm shadow.
   * `you` / `them` / `butter`: the same cream card with a soft corner wash (blush = me,
   * sage = my person, butter = time and celebration).
   * `quiet`: a flat oat-chip fill. `dashed` is for "coming soon" placeholders.
   */
  tone?: 'surface' | 'quiet' | 'dashed' | 'you' | 'them' | 'butter';
  padded?: boolean;
}

export function Card({ interactive, tone = 'surface', padded = true, className, ...rest }: CardProps) {
  const cream = tone === 'surface' || tone === 'you' || tone === 'them' || tone === 'butter';
  return (
    <div
      className={cx(
        'rounded-[var(--radius-card)]',
        cream && 'card-cream',
        tone === 'you' && 'card-wash-you',
        tone === 'them' && 'card-wash-them',
        tone === 'butter' && 'card-wash-butter',
        tone === 'quiet' && 'bg-surface-2',
        tone === 'dashed' && 'border border-dashed border-faint/80 bg-transparent',
        padded && 'p-4',
        interactive && 'hover-lift press tap',
        className,
      )}
      {...rest}
    />
  );
}
