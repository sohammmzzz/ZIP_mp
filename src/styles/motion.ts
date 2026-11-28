/**
 * Motion tokens (PLAN §3.2). Durations are in seconds (Motion's unit); `durMs` mirrors them in ms.
 * CSS equivalents live in globals.css as --dur-* / --ease-*.
 */
import type { Transition } from 'motion/react';

export const durMs = {
  instant: 80,
  quick: 140,
  base: 220,
  gentle: 360,
  slow: 600,
  ambient: 2400,
} as const;

export const dur = {
  instant: 0.08,
  quick: 0.14,
  base: 0.22,
  gentle: 0.36,
  slow: 0.6,
  ambient: 2.4,
} as const;

type Bezier = [number, number, number, number];

export const ease = {
  standard: [0.2, 0, 0, 1] as Bezier,
  enter: [0.05, 0.7, 0.1, 1] as Bezier,
  exit: [0.3, 0, 0.8, 0.15] as Bezier,
} as const;

export const spring = {
  snappy: { type: 'spring', stiffness: 520, damping: 34 },
  soft: { type: 'spring', stiffness: 260, damping: 26 },
  pop: { type: 'spring', stiffness: 380, damping: 18 },
} as const satisfies Record<string, Transition>;

/** Ready-made transitions. */
export const t = {
  press: { duration: dur.instant, ease: ease.standard },
  quick: { duration: dur.quick, ease: ease.standard },
  base: { duration: dur.base, ease: ease.standard },
  enter: { duration: dur.gentle, ease: ease.enter },
  exit: { duration: dur.base, ease: ease.exit },
} as const satisfies Record<string, Transition>;

/** Path drawing (§3.3 #1, #4). */
export const pathTiming = {
  segmentMs: 90,
  backtrackMs: 120,
} as const;

/** Celebration cap (§3.2 calm limits). */
export const CELEBRATION_MAX_MS = 1200;
