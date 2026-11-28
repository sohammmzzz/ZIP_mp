'use client';

import { AnimatePresence, m } from 'motion/react';
import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { CanBuddy } from '@/components/brand/CanBuddy';
import { useCalm } from '@/components/providers/useCalm';
import {
  installMode,
  isInstallEligible,
  isInstallSnoozed,
  onInstallPromptChange,
  promptInstall,
  snoozeInstall,
  type InstallMode,
} from '@/lib/pwa';
import { dur, ease, spring } from '@/styles/motion';
import { IosInstallSheet } from './IosInstallSheet';

export interface InstallCardProps {
  /** Skip the eligibility gate (first finished game / pairing). Default false. */
  force?: boolean;
  className?: string;
}

/**
 * Gentle install card for the Home tab (PLAN §8.6). Shows only when eligible, not installed, not
 * snoozed, and the platform can install: Android/desktop (`beforeinstallprompt`), iOS Safari
 * (guide sheet) or in-app browsers ("open in Safari/Chrome").
 */
export function InstallCard({ force = false, className }: InstallCardProps) {
  const [mode, setMode] = useState<InstallMode>(null);
  const [hidden, setHidden] = useState(true);
  const [sheet, setSheet] = useState(false);
  const calm = useCalm();

  useEffect(() => {
    const sync = () => {
      setMode(installMode());
      setHidden(isInstallSnoozed() || (!force && !isInstallEligible()));
    };
    sync();
    return onInstallPromptChange(sync);
  }, [force]);

  const visible = !hidden && mode !== null;

  const later = () => {
    snoozeInstall(14);
    setHidden(true);
  };

  const install = async () => {
    if (mode === 'ios') return setSheet(true);
    if (mode === 'prompt') {
      const r = await promptInstall();
      if (r !== 'dismissed') setHidden(true);
    }
  };

  return (
    <>
      <AnimatePresence>
        {visible && (
          <m.div
            initial={calm ? { opacity: 0 } : { opacity: 0, y: 14, rotate: -1.5 }}
            animate={calm ? { opacity: 1 } : { opacity: 1, y: 0, rotate: 0 }}
            exit={calm ? { opacity: 0 } : { opacity: 0, y: 6, transition: { duration: dur.base, ease: ease.exit } }}
            transition={calm ? { duration: dur.base } : { ...spring.soft, rotate: spring.string }}
            style={{ transformOrigin: '50% 0%' }}
            className={className}
          >
            <Card tone="you" className="flex items-center gap-3.5 overflow-hidden">
              <div className="flex h-[68px] w-14 shrink-0 items-end justify-center">
                <CanBuddy who="you" size={62} mood="happy" label="your can" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-display font-soft text-[17px] leading-snug text-ink">
                  {mode === 'in-app' ? 'this browser can’t keep a can.' : 'keep your can on the home screen.'}
                </p>
                <p className="mt-0.5 text-[14px] leading-snug text-muted">
                  {mode === 'in-app' ? 'open tincan in Safari or Chrome to install it.' : 'it opens like an app, string and all.'}
                </p>
                <div className="mt-2.5 flex gap-2">
                  {mode !== 'in-app' && (
                    <Button size="sm" icon="download" onClick={install}>
                      install
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" className="text-muted" onClick={later}>
                    later
                  </Button>
                </div>
              </div>
            </Card>
          </m.div>
        )}
      </AnimatePresence>
      <IosInstallSheet open={sheet} onClose={() => setSheet(false)} />
    </>
  );
}
