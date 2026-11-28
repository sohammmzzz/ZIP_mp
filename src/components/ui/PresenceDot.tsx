import { cx } from './cx';

export type PresenceStatus = 'online' | 'playing' | 'offline';

export interface PresenceDotProps {
  status: PresenceStatus;
  size?: number;
  className?: string;
  /** Visually hidden label for screen readers; defaults to the status. */
  label?: string;
}

/**
 * Presence dot (§3.3 #13). Online breathes slowly (CSS only; pauses when the tab is hidden and
 * under reduced motion). Playing = periwinkle ring. Offline = hollow.
 */
export function PresenceDot({ status, size = 10, className, label }: PresenceDotProps) {
  return (
    <span className={cx('relative inline-flex shrink-0 items-center justify-center', className)} style={{ width: size, height: size }}>
      {status === 'online' && (
        <>
          <span className="breathe absolute inset-0 rounded-full bg-ok/35" style={{ transform: 'scale(1.6)' }} aria-hidden />
          <span className="relative size-full rounded-full bg-ok" aria-hidden />
        </>
      )}
      {status === 'playing' && (
        <span className="relative size-full rounded-full bg-them ring-2 ring-them/30" aria-hidden />
      )}
      {status === 'offline' && <span className="relative size-full rounded-full border-[1.5px] border-faint" aria-hidden />}
      <span className="sr-only">{label ?? status}</span>
    </span>
  );
}
