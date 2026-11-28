import type { ReactNode } from 'react';
import { cx } from '@/components/ui/cx';

export interface ScreenProps {
  children: ReactNode;
  className?: string;
  /** Add top safe-area padding (when there's no AppBar). */
  safeTop?: boolean;
  /** Add bottom safe-area padding (when there's no tab bar). */
  safeBottom?: boolean;
  /** Lock to exactly one screen height (game screens). */
  fixed?: boolean;
}

/**
 * Full-height screen with dvh sizing and safe-area handling (PLAN §2.0).
 * Content column is already ≤480px via `.app-column` in the root layout.
 */
export function Screen({ children, className, safeTop, safeBottom, fixed }: ScreenProps) {
  return (
    <div
      className={cx(
        'flex flex-col px-safe',
        fixed ? 'h-screen-d overflow-hidden' : 'min-h-screen-d',
        safeTop && 'pt-safe',
        className,
      )}
      style={safeBottom ? { paddingBottom: 'max(16px, env(safe-area-inset-bottom))' } : undefined}
    >
      {children}
    </div>
  );
}

/** Pins its children to the bottom third (thumb zone) with safe-area spacing. */
export function ThumbZone({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx('mt-auto flex flex-col gap-3 px-4 pt-4', className)} style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
      {children}
    </div>
  );
}
