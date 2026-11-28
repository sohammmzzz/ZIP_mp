'use client';

import { useEffect, useState } from 'react';

/** Re-renders every `ms` (default 30s) with the current time; 0 during SSR to avoid mismatches. */
export function useNow(ms = 30_000): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first client tick
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
