import type { MatchDifficulty } from '@/lib/db/types';

export function difficultyLabel(d: MatchDifficulty | string): string {
  return d === 'mix' ? 'mix' : d === 'medium' ? 'medium' : d;
}

export function settingsLine(m: { gridSize: number; difficulty: MatchDifficulty | string; totalRounds: number }): string {
  return `${m.gridSize}×${m.gridSize} · ${difficultyLabel(m.difficulty)} · best of ${m.totalRounds}`;
}

/** 42_100 → "0:42", 61_000 → "1:01" (no tenths; for banners and tables). */
export function shortTime(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return '—';
  const total = Math.max(0, Math.round(ms / 100) / 10);
  const m = Math.floor(total / 60);
  const s = total - m * 60;
  const whole = Math.floor(s);
  return `${m}:${String(whole).padStart(2, '0')}`;
}

/** 42_130 → "0:42.1" */
export function preciseTime(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return '—';
  const tenths = Math.floor(Math.max(0, ms) / 100);
  const t = tenths % 10;
  const sec = Math.floor(tenths / 10);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}.${t}`;
}

/** Rounds input rule (PLAN §2.6): a preset 2..10, or a custom count with 2 < n < 100. */
export const ROUND_PRESETS = [2, 3, 5, 7, 10] as const;
export const CUSTOM_MIN = 3;
export const CUSTOM_MAX = 99;

export function validateRounds(n: unknown, custom: boolean): string | null {
  if (typeof n !== 'number' || !Number.isInteger(n)) return 'pick a whole number of rounds';
  if (custom) {
    if (n < CUSTOM_MIN || n > CUSTOM_MAX) return `custom rounds go from ${CUSTOM_MIN} to ${CUSTOM_MAX}`;
    return null;
  }
  if (n < 2 || n > CUSTOM_MAX) return 'rounds must be between 2 and 99';
  return null;
}
