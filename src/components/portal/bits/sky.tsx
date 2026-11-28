'use client';

import { cx } from '@/components/ui/cx';
import { localTimeIn, partsIn, type PresenceStatus } from '../lib/time';

export type SkyPhase = 'night' | 'dawn' | 'day' | 'dusk';

/** Presentational: which sky an hour belongs to. */
export function skyPhase(hour: number): SkyPhase {
  if (hour < 5 || hour >= 21) return 'night';
  if (hour < 8) return 'dawn';
  if (hour < 17) return 'day';
  return 'dusk';
}

export const isNight = (hour: number) => skyPhase(hour) === 'night';

/** A small hand-drawn sun (day) or crescent moon (night), in butter. */
export function SkyGlyph({ hour, size = 18, className }: { hour: number; size?: number; className?: string }) {
  const night = isNight(hour);
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className={cx('shrink-0', className)}>
      {night ? (
        <>
          <path d="M15.5 3.2a8.6 8.6 0 1 0 5.3 13.6A7 7 0 0 1 15.5 3.2Z" fill="var(--butter)" stroke="var(--latte)" strokeWidth={1.2} strokeLinejoin="round" />
          <circle cx={10} cy={12} r={1} fill="var(--latte)" opacity={0.35} />
          <circle cx={13} cy={16.5} r={0.8} fill="var(--latte)" opacity={0.3} />
        </>
      ) : (
        <>
          <g stroke="var(--latte)" strokeWidth={1.5} strokeLinecap="round">
            {Array.from({ length: 8 }, (_, i) => {
              const a = (i * Math.PI) / 4;
              return <line key={i} x1={12 + Math.cos(a) * 8} y1={12 + Math.sin(a) * 8} x2={12 + Math.cos(a) * 10.4} y2={12 + Math.sin(a) * 10.4} />;
            })}
          </g>
          <circle cx={12} cy={12} r={5.4} fill="var(--butter)" stroke="var(--latte)" strokeWidth={1.2} />
        </>
      )}
    </svg>
  );
}

/** One brand-voice line about your person, from presence + their local hour. */
export function partnerLine(name: string, status: PresenceStatus, tz: string, now: number): string {
  if (status === 'playing') return `${name}'s mid-puzzle. the string's humming.`;
  if (status === 'online') return `${name}'s holding the other can. say hi with a race?`;
  const { hour } = partsIn(tz, now);
  const at = localTimeIn(tz, now);
  if (hour >= 23 || hour < 6) return `it's ${at} for ${name}. probably asleep. probably.`;
  if (hour < 10) return `it's ${at} for ${name}. coffee first, then races.`;
  if (status === 'away') return `${name} stepped away. the can's still warm.`;
  return `the string's a bit slack — send ${name} a race?`;
}

/** "you · 9:10pm ☾" clock chip in DM Mono. */
export function ClockChip({ who, name, tz, now }: { who: 'you' | 'them'; name: string; tz: string; now: number }) {
  const hour = now ? partsIn(tz, now).hour : 12;
  return (
    <div
      className={cx(
        'flex min-w-0 flex-1 items-center gap-2 rounded-2xl px-3 py-2',
        who === 'you' ? 'bg-you-soft/70' : 'flex-row-reverse bg-them-soft/70 text-right',
      )}
    >
      <SkyGlyph hour={hour} size={20} />
      <span className="min-w-0">
        <span className={cx('block truncate text-[12px]', who === 'you' ? 'text-you-ink' : 'text-them-ink')}>{name}</span>
        <span className="block font-mono text-[15px] tabular text-ink" suppressHydrationWarning>
          {now ? localTimeIn(tz, now) : '—'}
        </span>
      </span>
    </div>
  );
}
