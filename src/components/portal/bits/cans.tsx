'use client';

import { AnimatePresence, m } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { CanBuddy, CanPair, type CanMood } from '@/components/brand/CanBuddy';
import { cx } from '@/components/ui/cx';
import { usePartnerPresence } from '@/lib/presence';
import { spring } from '@/styles/motion';
import type { PresenceStatus } from '../lib/time';

/** A can character wearing your emoji as a pin on its label band (CanBuddy's native `emoji`). */
export function WearingCan({
  emoji,
  who = 'you',
  size = 112,
  mood = 'happy',
  facing,
  label,
  interactive = true,
  onBoop,
  className,
}: {
  emoji: string;
  who?: 'you' | 'them';
  size?: number;
  mood?: CanMood;
  facing?: 'left' | 'right';
  label?: string;
  interactive?: boolean;
  onBoop?: () => void;
  className?: string;
}) {
  return (
    <span className={cx('relative inline-flex shrink-0', className)}>
      <CanBuddy who={who} size={size} mood={mood} facing={facing} label={label} interactive={interactive} emoji={emoji} onBoop={onBoop} />
    </span>
  );
}

/** Your can holding out its string: it dangles and sways gently while you wait (CSS loop). */
export function DanglingCan({ emoji, size = 92, mood = 'idle', className }: { emoji: string; size?: number; mood?: CanMood; className?: string }) {
  return (
    <div className={cx('relative flex items-end', className)}>
      <WearingCan emoji={emoji} size={size} mood={mood} facing="right" />
      <svg aria-hidden width={size * 0.95} height={size * 1.05} viewBox="0 0 90 100" className="-ml-2 overflow-visible" style={{ marginBottom: size * 0.22 }}>
        <g className="portal-dangle" style={{ transformOrigin: '2px 30px' }}>
          <path d="M2 30 C 30 26, 46 34, 52 58 S 56 86, 58 92" fill="none" stroke="var(--latte)" strokeWidth={2.4} strokeLinecap="round" />
          <circle cx={58} cy={93} r={4} fill="var(--butter)" stroke="var(--latte)" strokeWidth={1.8} />
        </g>
      </svg>
    </div>
  );
}

export function presenceTension(s: PresenceStatus): number {
  return s === 'playing' ? 1 : s === 'online' ? 0.85 : s === 'away' ? 0.45 : 0.1;
}

const THEM_MOOD: Record<PresenceStatus, CanMood> = { playing: 'thinking', online: 'happy', away: 'idle', offline: 'sleepy' };
const YOU_MOOD: Record<PresenceStatus, CanMood> = { playing: 'cheer', online: 'love', away: 'idle', offline: 'idle' };

/**
 * The hero: you and your person as two cans. The string is taut when they're here or playing,
 * slack and dozing when they're not. Tapping a can boops it (CanPair handles it).
 */
export function PresencePair({
  width = 280,
  myEmoji,
  theirEmoji,
  theirName,
  className,
}: {
  width?: number;
  myEmoji: string;
  theirEmoji: string;
  theirName: string;
  className?: string;
}) {
  const p = usePartnerPresence();
  const status = p.status;
  const [boop, setBoop] = useState<{ who: 'you' | 'them'; n: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const onBoop = (who: 'you' | 'them') => {
    setBoop((b) => ({ who, n: (b?.n ?? 0) + 1 }));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setBoop(null), 900);
  };
  return (
    <div className={cx('relative flex flex-col items-center', className)}>
      <AnimatePresence>
        {boop && (
          <m.span
            key={boop.n}
            aria-hidden
            initial={{ opacity: 0, y: 6, scale: 0.7 }}
            animate={{ opacity: 1, y: -4, scale: 1 }}
            exit={{ opacity: 0, y: -14, transition: { duration: 0.3 } }}
            transition={spring.pop}
            className={cx(
              'pointer-events-none absolute top-0 z-10 rounded-full px-2.5 py-0.5 font-display text-[13px] font-soft shadow-soft',
              boop.who === 'you' ? 'bg-you-soft text-you-ink' : 'bg-them-soft text-them-ink',
            )}
            style={boop.who === 'you' ? { left: '12%' } : { right: '12%' }}
          >
            {boop.who === 'them' && status === 'offline' ? 'zz… boop' : 'boop'}
          </m.span>
        )}
      </AnimatePresence>
      <CanPair
        onBoop={onBoop}
        label={`you and ${theirName}, ${status === 'offline' ? 'string slack' : 'string taut'}`}
        width={width}
        tension={presenceTension(status)}
        themStatus={status === 'playing' ? 'playing' : status === 'online' ? 'online' : 'offline'}
        moodYou={YOU_MOOD[status]}
        moodThem={THEM_MOOD[status]}
        interactive
      />
      <div className="mt-1 flex w-full items-center justify-between px-1 text-[13px]" style={{ maxWidth: width }}>
        <span className="flex items-center gap-1 text-you-ink">
          <span aria-hidden>{myEmoji}</span> you
        </span>
        <span className="flex min-w-0 items-center gap-1 text-them-ink">
          <span className="truncate">{theirName}</span> <span aria-hidden>{theirEmoji}</span>
        </span>
      </div>
    </div>
  );
}
