'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import { cx } from '@/components/ui/cx';

/**
 * A very slow, subtle animated backdrop (DESIGN.md §7). Place it as the first child of a
 * `relative isolate` parent: it fills the parent absolutely, sits behind the content (z -1) and
 * ignores pointer events. Pure CSS loops (src/styles/shell.css), 14–30s periods, very low
 * contrast. Paused while the tab is hidden (`<html data-hidden>`) or scrolled offscreen; still
 * under reduced motion (OS or `<html data-motion="reduce">`).
 *
 * - `paper`: two huge, soft blush and sage blobs drifting.
 * - `sky`: an evening-to-day gradient with 8 slowly twinkling butter stars.
 * - `thread`: two faint latte strings that slowly sway.
 *
 * Don't stack two in view, and don't use one behind the board while playing.
 */
export interface AmbientBackgroundProps {
  /** 'paper' = drifting blush/sage blobs · 'sky' = day/night sky with slow stars · 'thread' = faint drifting strings */
  variant?: 'paper' | 'sky' | 'thread';
  className?: string;
  /** Opacity multiplier, 0..1.5. Default 1. */
  intensity?: number;
}

// Fixed, hand-placed stars (asymmetric on purpose; no randomness → no hydration mismatch).
const STARS: Array<{ x: number; y: number; s: number; d: number; delay: number }> = [
  { x: 12, y: 9, s: 9, d: 7.5, delay: -1.2 },
  { x: 31, y: 4, s: 6, d: 9.5, delay: -4.4 },
  { x: 58, y: 12, s: 7, d: 8.2, delay: -2.1 },
  { x: 81, y: 6, s: 10, d: 11, delay: -6.3 },
  { x: 92, y: 21, s: 6, d: 7, delay: -3.3 },
  { x: 70, y: 27, s: 5, d: 10, delay: -8.1 },
  { x: 22, y: 24, s: 5, d: 12.5, delay: -5.6 },
  { x: 44, y: 31, s: 6, d: 9, delay: -0.4 },
];

function Star() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden>
      <path d="M10 0c.6 5.6 3.8 9 10 10-6.2 1-9.4 4.4-10 10-.6-5.6-3.8-9-10-10C6.2 9 9.4 5.6 10 0Z" fill="currentColor" />
    </svg>
  );
}

function Thread({ sag }: { sag: number }) {
  return (
    <svg viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden>
      <path
        d={`M-10 20 C 110 ${20 + sag}, 290 ${20 + sag}, 410 20`}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function AmbientBackground({ variant = 'paper', className, intensity = 1 }: AmbientBackgroundProps) {
  const ref = useRef<HTMLDivElement>(null);

  // Pause the loops while scrolled out of view (cheap: one observer per instance).
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) el.removeAttribute('data-paused');
      else el.setAttribute('data-paused', '');
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const i = Math.max(0, Math.min(1.5, intensity));

  return (
    <div
      ref={ref}
      aria-hidden
      data-variant={variant}
      className={cx('amb', className)}
      style={{ '--amb-i': i } as CSSProperties}
    >
      {variant === 'paper' && (
        <>
          <div className="amb-blob amb-blob--you" />
          <div className="amb-blob amb-blob--them" />
          <div className="amb-grain" />
        </>
      )}
      {variant === 'sky' && (
        <>
          <div className="amb-sky" />
          <div className="amb-sky-warm" />
          {STARS.map((s, k) => (
            <div
              key={k}
              className="amb-star"
              style={
                {
                  left: `${s.x}%`,
                  top: `${s.y}%`,
                  '--s': `${s.s}px`,
                  '--d': `${s.d}s`,
                  '--delay': `${s.delay}s`,
                } as CSSProperties
              }
            >
              <Star />
            </div>
          ))}
        </>
      )}
      {variant === 'thread' && (
        <>
          <div className="amb-thread amb-thread--a">
            <Thread sag={46} />
          </div>
          <div className="amb-thread amb-thread--b">
            <Thread sag={30} />
          </div>
        </>
      )}
    </div>
  );
}
