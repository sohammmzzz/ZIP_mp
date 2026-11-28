'use client';

import type { CanMood } from '@/components/brand/CanBuddy';
import { cx } from '@/components/ui/cx';
import { WearingCan } from '../bits/cans';
import { SkyGlyph, skyPhase, type SkyPhase } from '../bits/sky';
import { localTimeIn, partsIn } from '../lib/time';

const MOOD: Record<SkyPhase, CanMood> = { night: 'sleepy', dawn: 'idle', day: 'happy', dusk: 'love' };
const PHASES: SkyPhase[] = ['night', 'dawn', 'day', 'dusk'];
const STARS: Array<[number, number, number]> = [
  [12, 18, 1.4],
  [26, 40, 1],
  [41, 14, 1.2],
  [58, 30, 0.9],
  [70, 12, 1.5],
  [83, 36, 1.1],
  [92, 20, 0.8],
];

/**
 * "Where are you right now?": a little sky over your can. The sky crossfades and the sun or moon
 * swings along its arc (a single transform transition) when you pick a timezone.
 */
export function SkyScene({ tz, emoji, now, className }: { tz: string; emoji: string; now: number; className?: string }) {
  const { hour, minute } = now ? partsIn(tz, now) : { hour: 12, minute: 0 };
  const phase = skyPhase(hour);
  const h = hour + minute / 60;
  const sunUp = h >= 6 && h < 18;
  const f = sunUp ? (h - 6) / 12 : (((h - 18 + 24) % 24) / 12);
  const angle = -68 + 136 * f;

  return (
    <div className={cx('portal-sky h-[188px] w-full', className)} data-phase={phase} role="img" aria-label={`it's ${now ? localTimeIn(tz, now) : '…'} there`}>
      {PHASES.map((p) => (
        <div key={p} className="portal-sky__layer" data-sky={p} aria-hidden />
      ))}
      <svg className="portal-sky__stars" viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden>
        {STARS.map(([x, y, r], i) => (
          <circle key={i} cx={x} cy={y} r={r * 0.6} fill="var(--butter)" opacity={0.85} />
        ))}
      </svg>

      {/* the orb rides an arm pivoting below the horizon */}
      <div className="absolute left-1/2 top-[210px] size-0" aria-hidden>
        <div className="portal-sky__orb" style={{ transform: `rotate(${angle}deg)` }}>
          <div style={{ transform: `translate(-50%, -168px) rotate(${-angle}deg)` }} className="portal-sky__orb w-fit">
            <SkyGlyph hour={sunUp ? 12 : 0} size={36} />
          </div>
        </div>
      </div>

      <div className="portal-sky__ground" aria-hidden />
      <span className="portal-sky__clock absolute right-4 top-3 font-mono text-[15px] tabular text-ink" suppressHydrationWarning aria-hidden>
        {now ? localTimeIn(tz, now) : ' '}
      </span>
      <div className="absolute bottom-2 left-1/2 -translate-x-1/2">
        <WearingCan emoji={emoji} size={84} mood={MOOD[phase]} />
      </div>
    </div>
  );
}
