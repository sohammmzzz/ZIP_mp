'use client';

import { useMemo } from 'react';
import { localTimeIn } from './lib/time';
import { useNow } from './useNow';

const FALLBACK_ZONES = [
  'UTC',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Africa/Lagos',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
  'Pacific/Auckland',
  'America/Sao_Paulo',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
];

export function allTimezones(): string[] {
  try {
    const list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone');
    if (list?.length) return list.includes('UTC') ? list : ['UTC', ...list];
  } catch {
    /* old browser */
  }
  return FALLBACK_ZONES;
}

export function detectTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export const prettyZone = (tz: string) => tz.replace(/_/g, ' ').replace(/\//g, ' / ');

/** Native select (best on phones) of IANA zones, with the local time in the chosen one. */
export function TimezoneSelect({ value, onChange, id }: { value: string; onChange: (tz: string) => void; id?: string }) {
  const now = useNow(30_000);
  // The zone list comes from the runtime's Intl data, which differs between the server and the
  // browser: render only the chosen zone until mounted (now > 0) so hydration text matches.
  const mounted = now > 0;
  const zones = useMemo(() => {
    if (!mounted) return [value];
    const z = allTimezones();
    return z.includes(value) ? z : [value, ...z];
  }, [value, mounted]);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative flex h-[52px] items-center rounded-2xl border border-line bg-surface px-4 focus-within:border-you/70">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-full w-full appearance-none bg-transparent pr-8 text-[17px] text-ink outline-none"
          aria-label="timezone"
        >
          {zones.map((z) => (
            <option key={z} value={z}>
              {prettyZone(z)}
            </option>
          ))}
        </select>
        <span className="pointer-events-none absolute right-4 text-muted" aria-hidden>
          ▾
        </span>
      </div>
      <p className="px-1 text-[13px] text-muted" suppressHydrationWarning>
        {now ? `it's ${localTimeIn(value, now)} there right now` : ' '}
      </p>
    </div>
  );
}
