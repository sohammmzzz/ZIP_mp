'use client';

import { SerwistProvider, useSerwist } from '@serwist/turbopack/react';
import { useEffect, type ReactNode } from 'react';
import { applyUpdate, captureInstallPrompt, onUpdateChange, setUpdateReady, shouldShowUpdate } from '@/lib/pwa';
import { useToast } from '@/components/ui/Toast';

const SW_ENABLED = process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_DISABLE_SW !== '1';

/**
 * Registers the Serwist service worker (production only), captures `beforeinstallprompt`,
 * and wires the update flow: new worker waits → toast → SKIP_WAITING → reload on `controlling`.
 */
export function PwaProvider({ children }: { children: ReactNode }) {
  return (
    <SerwistProvider swUrl="/serwist/sw.js" disable={!SW_ENABLED} cacheOnNavigation={false} reloadOnOnline={false}>
      <PwaWatcher />
      {children}
    </SerwistProvider>
  );
}

function PwaWatcher() {
  const { serwist } = useSerwist();
  const toast = useToast();

  useEffect(() => captureInstallPrompt(), []);

  useEffect(() => {
    if (!serwist) return;
    const onWaiting = () => {
      setUpdateReady(() => {
        serwist.addEventListener('controlling', () => window.location.reload());
        serwist.messageSkipWaiting();
      });
    };
    serwist.addEventListener('waiting', onWaiting);
    return () => serwist.removeEventListener('waiting', onWaiting);
  }, [serwist]);

  // Update toast: "a new version of tincan is ready · refresh". Waits while a match defers updates.
  useEffect(() => {
    const sync = () => {
      if (shouldShowUpdate()) {
        toast.show({
          id: 'sw-update',
          title: 'a new version of tincan is ready',
          action: { label: 'refresh', onClick: applyUpdate },
          duration: 0,
        });
      } else {
        toast.dismiss('sw-update');
      }
    };
    sync();
    return onUpdateChange(sync);
  }, [toast]);

  return null;
}
