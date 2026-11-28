'use client';

import { useEffect, useRef } from 'react';
import { cx } from '@/components/ui/cx';

export function formatMs(ms: number, tenths = true): string {
  const clamped = Math.max(0, ms);
  const totalTenths = Math.floor(clamped / 100);
  const t = totalTenths % 10;
  const totalSec = Math.floor(totalTenths / 10);
  const s = totalSec % 60;
  const mnt = Math.floor(totalSec / 60);
  const base = `${mnt}:${String(s).padStart(2, '0')}`;
  return tenths ? `${base}.${t}` : base;
}

export interface TimerProps {
  /** Start time in the `now()` domain; null = not started (shows 0:00.0). */
  startedAt: number | null;
  /** Freeze at this time (finish). */
  stoppedAt?: number | null;
  /** Added to the elapsed time (e.g. hint penalties). */
  penaltyMs?: number;
  /** Clock source; pass `serverNow` from lib/clock for races. Default Date.now. */
  now?: () => number;
  /** Colour the frozen value takes (§3.3 #7). */
  who?: 'you' | 'them';
  tenths?: boolean;
  className?: string;
}

/**
 * A mono clock face (DM Mono, tabular digits) in a cream pill. Fixed-width timer (DM Mono, tabular digits). Updates its own text node via rAF (only when the
 * displayed tenth changes), so the surrounding tree never re-renders while time runs.
 */
export function Timer({ startedAt, stoppedAt = null, penaltyMs = 0, now = Date.now, who = 'you', tenths = true, className }: TimerProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const nowRef = useRef(now);
  useEffect(() => {
    nowRef.current = now;
  });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const render = (ms: number) => {
      const txt = formatMs(ms, tenths);
      if (el.textContent !== txt) el.textContent = txt;
    };
    if (startedAt == null) return render(penaltyMs);
    if (stoppedAt != null) return render(stoppedAt - startedAt + penaltyMs);
    let raf = 0;
    const tick = () => {
      render(nowRef.current() - startedAt + penaltyMs);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [startedAt, stoppedAt, penaltyMs, tenths]);

  const frozen = stoppedAt != null && startedAt != null;
  const running = startedAt != null && stoppedAt == null;
  return (
    <span
      role="timer"
      aria-live="off"
      className={cx(
        'zip-clock font-mono tabular tracking-tight transition-colors duration-200',
        running && 'is-running',
        frozen && (who === 'you' ? 'is-you' : 'is-them'),
        frozen ? (who === 'you' ? 'text-you-ink' : 'text-them-ink') : 'text-ink',
        className,
      )}
    >
      {/* the clock's little hand: butter while running, the player's colour once stopped */}
      <span className="zip-clock-hand" aria-hidden />
      <span ref={ref}>{formatMs(penaltyMs, tenths)}</span>
    </span>
  );
}
