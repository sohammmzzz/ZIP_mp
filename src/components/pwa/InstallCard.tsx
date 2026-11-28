'use client';

import { AnimatePresence, m } from 'motion/react';
import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { LogoMark } from '@/components/brand/Logo';
import {
  installMode,
  isInstallEligible,
  isInstallSnoozed,
  onInstallPromptChange,
  promptInstall,
  snoozeInstall,
  type InstallMode,
} from '@/lib/pwa';
import { spring } from '@/styles/motion';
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
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={spring.soft}
            className={className}
          >
            <Card className="flex items-center gap-3">
              <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-bg ring-1 ring-line">
                <LogoMark width={46} face={false} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] leading-snug text-ink">
                  {mode === 'in-app' ? 'open tincan in Safari or Chrome to install it' : 'keep tincan on your home screen. it opens like an app.'}
                </p>
                <div className="mt-2 flex gap-2">
                  {mode !== 'in-app' && (
                    <Button size="sm" onClick={install}>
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
