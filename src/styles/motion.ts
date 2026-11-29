/**
 * Motion tokens (PLAN §3.2, DESIGN.md §1.5). Durations are in seconds (Motion's unit); `durMs`
 * mirrors them in ms. CSS equivalents live in globals.css as --dur-* / --ease-* and in
 * src/styles/shell.css as --tc-ease-out.
 *
 * Two clocks: discrete changes (page, which item) use `ease.out` over ~500–700ms; continuous input
 * (finger, drag, sliding indicators) uses a spring (`spring.follow`, `spring.string`).
 */
import type { Transition } from 'motion/react';

export const durMs = {
  instant: 80,
  quick: 140,
  base: 220,
  gentle: 360,
  slow: 600,
  page: 620,
  ambient: 2400,
} as const;

export const dur = {
  instant: 0.08,
  quick: 0.14,
  base: 0.22,
  gentle: 0.36,
  slow: 0.6,
  /** Page / section entrances. */
  page: 0.62,
  ambient: 2.4,
} as const;

type Bezier = [number, number, number, number];

export const ease = {
  standard: [0.2, 0, 0, 1] as Bezier,
  enter: [0.05, 0.7, 0.1, 1] as Bezier,
  exit: [0.3, 0, 0.8, 0.15] as Bezier,
  /** The long, calm ease-out for discrete changes (DESIGN.md §1.5). */
  out: [0.32, 0.72, 0, 1] as Bezier,
  /** Symmetric, for loops and swings. */
  inOut: [0.45, 0, 0.55, 1] as Bezier,
} as const;

export const spring = {
  snappy: { type: 'spring', stiffness: 520, damping: 34 },
  soft: { type: 'spring', stiffness: 260, damping: 26 },
  pop: { type: 'spring', stiffness: 380, damping: 18 },
  /** Follows a finger / slides an indicator: calm, no overshoot to speak of. */
  follow: { type: 'spring', stiffness: 200, damping: 24, mass: 1 },
  /** A string settling: a little swing, then still. */
  string: { type: 'spring', stiffness: 140, damping: 14, mass: 0.9 },
  /** Hero objects arriving (Reveal kind="pop"). */
  hero: { type: 'spring', stiffness: 240, damping: 17, mass: 0.9 },
  /** Sheets: springy but not bouncy. */
  sheet: { type: 'spring', stiffness: 300, damping: 30, mass: 0.9 },
} as const satisfies Record<string, Transition>;

/** Ready-made transitions. */
export const t = {
  press: { duration: dur.instant, ease: ease.standard },
  quick: { duration: dur.quick, ease: ease.standard },
  base: { duration: dur.base, ease: ease.standard },
  enter: { duration: dur.gentle, ease: ease.enter },
  exit: { duration: dur.base, ease: ease.exit },
  /** Page and section entrances. */
  page: { duration: dur.page, ease: ease.out },
  /** Reduced-motion fallback: a short fade. */
  fade: { duration: dur.base, ease: ease.standard },
} as const satisfies Record<string, Transition>;

/** Per-item delay step for staggers, in seconds. */
export const STAGGER_STEP = 0.06;

/**
 * Stagger by distance from an anchor (DESIGN.md §1.5): `delay = |i − a| × step` seconds.
 * With `a = 0` it is a plain list-order stagger. `max` caps it so long lists don't drag.
 */
export function stagger(i: number, a = 0, step = STAGGER_STEP, max = 0.6): number {
  return Math.min(max, Math.abs(i - a) * step);
}

/**
 * Path drawing (§3.3 #1, #4). The segment tweens only apply to non-drag changes (keyboard, hints,
 * taps, undo); while a finger is down the head is drawn at the finger with no tween.
 */
export const pathTiming = {
  segmentMs: 90,
  backtrackMs: 120,
  /** On release, the head springs back from the finger to the end cell's centre. */
  settleMs: 110,
} as const;

/** Celebration cap (§3.2 calm limits). */
export const CELEBRATION_MAX_MS = 1200;
