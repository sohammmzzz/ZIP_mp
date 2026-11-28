'use client';

import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import { useEffect, useState, type ReactNode } from 'react';
import { ToastProvider } from '@/components/ui/Toast';
import { PwaProvider } from '@/components/pwa/PwaProvider';
import { LaunchAnimation } from '@/components/shell/LaunchAnimation';
import { PREFS_EVENT, getPortalPrefs } from '@/components/portal/lib/prefs';

/** Pauses ambient CSS animations while the tab is hidden (§3.6). */
function VisibilityFlag() {
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => {
      if (document.hidden) root.setAttribute('data-hidden', '');
      else root.removeAttribute('data-hidden');
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);
  return null;
}

function readOverride(): boolean {
  try {
    return getPortalPrefs().motion === 'reduce';
  } catch {
    return false;
  }
}

/**
 * The in-app reduced-motion override (Settings), applied app-wide: `<html data-motion="reduce">`
 * for CSS, and `reducedMotion="always"` on the root MotionConfig so portalled UI (Sheet, Toast)
 * and pages outside the (app) group honour it too, not just the OS setting.
 */
function useMotionOverride(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => {
      const r = readOverride();
      setReduce(r);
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
  return reduce;
}

/** Root client providers: Motion (lazy, reduced-motion aware), toasts, PWA, launch animation. */
export function AppProviders({ children }: { children: ReactNode }) {
  const reduce = useMotionOverride();
  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion={reduce ? 'always' : 'user'}>
        <ToastProvider>
          <PwaProvider>
            <VisibilityFlag />
            {children}
            <LaunchAnimation />
          </PwaProvider>
        </ToastProvider>
      </MotionConfig>
    </LazyMotion>
  );
}
