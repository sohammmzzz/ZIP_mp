/**
 * Vibration helper (PLAN §2.0, §3.3). `navigator.vibrate` exists on Android Chrome; iOS has no
 * Vibration API, so calls quietly do nothing there. Respects the `haptics` preference.
 */
import { getPrefs } from './storage';

export type HapticKind = 'tick' | 'checkpoint' | 'blocked' | 'success' | 'press';

const PATTERNS: Record<HapticKind, number | number[]> = {
  press: 4,
  tick: 6,
  checkpoint: 8,
  blocked: [5, 30, 5],
  success: 20,
};

let enabledCache: boolean | null = null;
let cacheAt = 0;

function enabled(): boolean {
  const now = Date.now();
  // Re-read the preference at most once a second: haptics fire during drags.
  if (enabledCache === null || now - cacheAt > 1000) {
    enabledCache = getPrefs().haptics;
    cacheAt = now;
  }
  return enabledCache;
}

export function canVibrate(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

export function haptic(kind: HapticKind | number | number[] = 'tick'): void {
  try {
    if (!canVibrate() || !enabled()) return;
    const pattern = typeof kind === 'string' ? PATTERNS[kind] : kind;
    navigator.vibrate(pattern);
  } catch {
    /* some browsers throw when called without user activation */
  }
}
