'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { haptic } from '@/lib/haptics';

export function RetryButton() {
  const router = useRouter();
  useEffect(() => {
    const back = () => window.location.reload();
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, []);
  return (
    <div className="flex flex-col gap-2">
      <Button
        size="lg"
        block
        onClick={() => {
          haptic('press');
          window.location.reload();
        }}
      >
        tug the string again
      </Button>
      <Button size="lg" block variant="ghost" onClick={() => router.push('/games/path')}>
        play solo meanwhile
      </Button>
      <p className="mt-1 text-[13px] text-muted">we’ll try again by ourselves the moment you’re back.</p>
    </div>
  );
}
