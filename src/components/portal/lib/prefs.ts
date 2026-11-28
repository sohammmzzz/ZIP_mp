'use client';

import { KEYS, getPrefs, local, setPrefs, type Prefs } from '@/lib/storage';

/** Portal prefs = the shared Prefs (theme/sound/haptics) + a reduced-motion override. */
export interface PortalPrefs extends Prefs {
  /** 'system' follows prefers-reduced-motion; 'reduce' always calms things down. */
  motion: 'system' | 'reduce';
}

export const PREFS_EVENT = 'tincan:prefs';

export function getPortalPrefs(): PortalPrefs {
  const p = getPrefs() as Prefs & { motion?: unknown };
  return { ...p, motion: p.motion === 'reduce' ? 'reduce' : 'system' };
}

export function setPortalPrefs(patch: Partial<PortalPrefs>): PortalPrefs {
  const { motion, ...rest } = patch;
  setPrefs(rest); // applies data-theme on <html> when theme changes
  if (motion) local.set(KEYS.prefs, { ...getPrefs(), motion });
  const next = getPortalPrefs();
  try {
    window.dispatchEvent(new CustomEvent(PREFS_EVENT, { detail: next }));
  } catch {
    /* SSR */
  }
  return next;
}
