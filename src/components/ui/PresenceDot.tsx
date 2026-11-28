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
 * Presence dot (§3.3 #13). Online breathes slowly (a sage halo); playing sends out a slow sage
 * ripple, like a can ringing; offline is a hollow tin ring. CSS only: pauses when the tab is
 * hidden and stops under reduced motion (OS or in-app).
 */
export function PresenceDot({ status, size = 10, className, label }: PresenceDotProps) {
  return (
    <span className={cx('relative inline-flex shrink-0 items-center justify-center', className)} style={{ width: size, height: size }}>
      {status === 'online' && (
        <>
          <span className="breathe absolute inset-0 rounded-full bg-them/35" style={{ transform: 'scale(1.6)' }} aria-hidden />
          <span className="relative size-full rounded-full bg-them shadow-[inset_0_-1px_0_rgb(0_0_0/0.12)]" aria-hidden />
        </>
      )}
      {status === 'playing' && (
        <>
          <span className="presence-ripple absolute inset-0 rounded-full bg-them/60" aria-hidden />
          <span className="relative size-full rounded-full bg-them ring-2 ring-butter" aria-hidden />
        </>
      )}
      {status === 'offline' && <span className="relative size-full rounded-full border-[1.5px] border-tin-shade bg-surface" aria-hidden />}
      <span className="sr-only">{label ?? status}</span>
    </span>
  );
}
