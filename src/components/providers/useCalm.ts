'use client';

import { useReducedMotionConfig } from 'motion/react';

/**
 * true when motion should be calm: the OS setting (prefers-reduced-motion) OR the in-app override
 * from Settings (`<html data-motion="reduce">`). Both are folded into the root
 * `<MotionConfig reducedMotion>` by AppProviders, so this reads that config. Use it instead of
 * Motion's `useReducedMotion()`, which only sees the OS setting.
 */
export function useCalm(): boolean {
  return Boolean(useReducedMotionConfig());
}
