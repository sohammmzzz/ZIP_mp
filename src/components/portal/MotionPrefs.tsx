'use client';

import { MotionConfig, useReducedMotion } from 'motion/react';
import { useEffect, useState, type ReactNode } from 'react';
import { PREFS_EVENT, getPortalPrefs } from './lib/prefs';

function readOverride(): boolean {
  try {
    return getPortalPrefs().motion === 'reduce';
  } catch {
    return false;
  }
}

/** true when motion should be calm: OS setting OR the in-app override (Settings). */
export function useCalmMotion(): boolean {
  const os = useReducedMotion();
  const [override, setOverride] = useState(false);
  useEffect(() => {
    const sync = () => setOverride(readOverride());
    sync();
    window.addEventListener(PREFS_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PREFS_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return Boolean(os) || override;
}

const CALM_CSS = `:root[data-motion="reduce"] .breathe{animation:none;opacity:1}
:root[data-motion="reduce"] .cell-tint,:root[data-motion="reduce"] .thread-tighten{animation:none}
:root[data-motion="reduce"] .portal-sway,:root[data-motion="reduce"] .portal-float{animation:none!important}`;

/**
 * Applies the reduced-motion override from Settings: a nested <MotionConfig reducedMotion="always">
 * for Motion components, plus `<html data-motion="reduce">` for the CSS ambient effects.
 */
export function MotionPrefs({ children }: { children: ReactNode }) {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const sync = () => {
      const r = readOverride();
      setReduce(r);
      const root = document.documentElement;
      if (r) root.setAttribute('data-motion', 'reduce');
      else root.removeAttribute('data-motion');
    };
    sync();
    window.addEventListener(PREFS_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PREFS_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return (
    <MotionConfig reducedMotion={reduce ? 'always' : 'user'}>
      <style>{CALM_CSS}</style>
      {children}
    </MotionConfig>
  );
}
