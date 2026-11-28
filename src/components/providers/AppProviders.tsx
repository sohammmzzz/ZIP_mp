'use client';

import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import { useEffect, type ReactNode } from 'react';
import { ToastProvider } from '@/components/ui/Toast';
import { PwaProvider } from '@/components/pwa/PwaProvider';
import { LaunchAnimation } from '@/components/shell/LaunchAnimation';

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

/** Root client providers: Motion (lazy, reduced-motion aware), toasts, PWA, launch animation. */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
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
