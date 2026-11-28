'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';

export function RetryButton() {
  const router = useRouter();
  useEffect(() => {
    const back = () => window.location.reload();
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, []);
  return (
    <div className="flex flex-col gap-2">
      <Button size="lg" block onClick={() => window.location.reload()}>
        try again
      </Button>
      <Button size="lg" block variant="ghost" onClick={() => router.push('/games/path')}>
        play solo
      </Button>
    </div>
  );
}
