'use client';
/** Small shared pieces of the race UI. */
import { AnimatePresence, animate, m, useReducedMotion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { KNOT_PATH } from '@/components/brand/Can';
import { CanBuddy, type CanMood } from '@/components/brand/CanBuddy';
import { cx } from '@/components/ui/cx';
import { haptic } from '@/lib/haptics';
import { useMatchStore } from '@/games/path/match/matchStore';
import { POKE_EMOJIS } from '@/games/path/match/types';
import { dur, ease, spring } from '@/styles/motion';

/** Number that counts up from `from` to `value` (§3.3 #11, 600ms). Instant under reduced motion. */
export function CountUp({ value, from = 0, duration = dur.slow, delay = 0, prefix = '', className }: {
  value: number;
  from?: number;
  duration?: number;
  delay?: number;
  prefix?: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduce || from === value) {
      el.textContent = `${prefix}${value}`;
      return;
    }
    const ctl = animate(from, value, {
      duration,
      delay,
      ease: ease.standard,
      onUpdate: (v) => {
        el.textContent = `${prefix}${Math.round(v)}`;
      },
    });
    return () => ctl.stop();
  }, [value, from, duration, delay, prefix, reduce]);
  return (
    <span ref={ref} className={cx('tabular', className)}>
      {prefix}
      {reduce ? value : from}
    </span>
  );
}

/**
 * Partner's live progress (broadcast, ~4/s) as a sage string filling toward a knot:
 * "🍓 Arya ───────•· · · · ♡ 58%". The filled cord slides in by transform (no layout per update);
 * the heart knot at the end fills and pops when they finish.
 */
export function PartnerProgress({ emoji, name, pct, done, label }: { emoji: string; name: string; pct: number; done?: boolean; label?: string }) {
  const reduce = useReducedMotion();
  const p = Math.round(Math.max(0, Math.min(1, done ? 1 : pct)) * 100);
  return (
    <div className="flex items-center gap-2 px-5" role="img" aria-label={`${name} progress ${p}%`}>
      <span className="text-[18px] leading-none" aria-hidden>
        {emoji}
      </span>
      <span className="w-14 truncate text-[13px] text-muted">{name}</span>
      <div className="relative flex h-5 flex-1 items-center" aria-hidden>
        {/* the slack, unfilled string */}
        <span className="absolute inset-x-0 top-1/2 h-0 -translate-y-1/2 border-t-2 border-dotted border-them/35" />
        {/* the filled cord + its bead, clipped to the track */}
        <span className="absolute inset-y-0 left-0 right-3 overflow-hidden">
          <m.span
            className="absolute inset-y-0 left-0 w-full"
            initial={false}
            animate={{ x: `${p - 100}%` }}
            transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 160, damping: 24 }}
          >
            <span className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-them" />
            <span className="absolute right-0 top-1/2 size-2.5 -translate-y-1/2 rounded-full border-2 border-surface bg-them" />
          </m.span>
        </span>
        {/* the knot it pulls toward */}
        <m.svg
          viewBox="-6 -7 12 11"
          className="absolute right-0 top-1/2 size-3.5 -translate-y-1/2 overflow-visible"
          initial={false}
          animate={done && !reduce ? { scale: [1, 1.5, 1] } : { scale: 1 }}
          transition={{ duration: 0.5, ease: [0.32, 0.72, 0, 1] }}
        >
          <path
            d={KNOT_PATH}
            fill={done ? 'var(--them)' : 'var(--surface)'}
            stroke="var(--them)"
            strokeWidth={1.2}
            style={{ transition: 'fill 240ms var(--ease-standard)' }}
          />
        </m.svg>
      </div>
      <span className="w-12 text-right text-[13px] tabular text-them-ink">{label ?? `${p}%`}</span>
    </div>
  );
}

/**
 * A player's can with name, readiness and presence. Ready = the can perks up (hops a little taller,
 * happy face); not ready = idle, or dozing when they're away.
 */
export function PlayerChip({ emoji, name, who, ready, status }: {
  emoji: string;
  name: string;
  who: 'you' | 'them';
  ready?: boolean;
  status?: 'online' | 'playing' | 'offline';
}) {
  const reduce = useReducedMotion();
  const mood: CanMood = ready ? 'happy' : status === 'offline' ? 'sleepy' : 'idle';
  return (
    <div className="flex flex-col items-center gap-2">
      <m.div
        className="relative"
        initial={false}
        animate={reduce ? { opacity: status === 'offline' ? 0.7 : 1 } : { y: ready ? -8 : 0, scale: ready ? 1.06 : 1, opacity: status === 'offline' ? 0.7 : 1 }}
        transition={{ type: 'spring', stiffness: 260, damping: 16 }}
      >
        <CanBuddy who={who} size={84} mood={mood} facing={who === 'you' ? 'right' : 'left'} label={`${name}'s can`} />
        {status && status !== 'offline' && (
          <span
            className={cx('absolute -right-1 top-1 size-3 rounded-full border-2 border-bg', status === 'playing' ? 'bg-butter' : 'bg-ok')}
            aria-hidden
          />
        )}
      </m.div>
      <span className="max-w-28 truncate text-[15px] text-ink">
        {name} <span aria-hidden>{emoji}</span>
      </span>
      <span className="relative h-6">
        <AnimatePresence mode="wait" initial={false}>
          {ready ? (
            <m.span
              key="ready"
              className={cx('flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[13px]', who === 'you' ? 'bg-you/12 text-you-ink' : 'bg-them/12 text-them-ink')}
              initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={reduce ? { duration: dur.quick } : spring.pop}
            >
              ✓ ready
            </m.span>
          ) : (
            <m.span key="not" className="text-[13px] text-faint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              not ready
            </m.span>
          )}
        </AnimatePresence>
      </span>
    </div>
  );
}

/** Gentle "waiting…" dots (stops under reduced motion). */
export function WaitingDots({ className }: { className?: string }) {
  const reduce = useReducedMotion();
  return (
    <span className={cx('inline-flex items-center gap-1 align-middle', className)} aria-hidden>
      {[0, 1, 2].map((i) => (
        <m.span
          key={i}
          className="size-1.5 rounded-full bg-current"
          initial={{ opacity: 0.35 }}
          animate={reduce ? { opacity: 0.6 } : { opacity: [0.3, 1, 0.3], y: [0, -2, 0] }}
          transition={reduce ? undefined : { duration: 1.6, repeat: Infinity, delay: i * 0.22, ease: 'easeInOut' }}
        />
      ))}
    </span>
  );
}

/** Tiny emoji reaction bar (broadcast pokes). */
export function PokeBar({ onPoke, className }: { onPoke: (emoji: string) => void; className?: string }) {
  const addPoke = useMatchStore((s) => s.addPoke);
  const last = useRef(0);
  return (
    <div className={cx('flex items-center justify-center gap-1', className)} role="group" aria-label="send a little reaction">
      {POKE_EMOJIS.map((e) => (
        <button
          key={e}
          type="button"
          aria-label={`send ${e}`}
          className="flex size-11 items-center justify-center rounded-full text-[20px] tap transition-transform active:scale-90"
          onClick={() => {
            const now = Date.now();
            if (now - last.current < 700) return; // calm: no spam
            last.current = now;
            haptic('press');
            addPoke(e, 'me');
            onPoke(e);
          }}
        >
          {e}
        </button>
      ))}
    </div>
  );
}

/** Floats incoming/outgoing pokes up 12px and fades them (≤ 1.2s). */
export function PokeLayer() {
  const pokes = useMatchStore((s) => s.pokes);
  const reduce = useReducedMotion();
  return (
    <div className="pointer-events-none fixed inset-x-0 top-24 z-40 mx-auto flex max-w-[480px] justify-between px-8" aria-live="polite">
      <div className="relative h-12 w-12">
        <AnimatePresence>
          {pokes
            .filter((p) => p.from === 'me')
            .slice(-1)
            .map((p) => (
              <m.span
                key={p.id}
                className="absolute inset-0 flex items-center justify-center text-[30px]"
                initial={{ opacity: 0, y: reduce ? 0 : 8 }}
                animate={{ opacity: [0, 1, 1, 0], y: reduce ? 0 : -12 }}
                transition={{ duration: 1.1, ease: ease.standard }}
              >
                {p.emoji}
              </m.span>
            ))}
        </AnimatePresence>
      </div>
      <div className="relative h-12 w-12">
        <AnimatePresence>
          {pokes
            .filter((p) => p.from === 'partner')
            .slice(-1)
            .map((p) => (
              <m.span
                key={p.id}
                className="absolute inset-0 flex items-center justify-center text-[30px]"
                initial={{ opacity: 0, y: reduce ? 0 : 8 }}
                animate={{ opacity: [0, 1, 1, 0], y: reduce ? 0 : -12 }}
                transition={{ duration: 1.1, ease: ease.standard }}
                aria-label={`your person sent ${p.emoji}`}
              >
                {p.emoji}
              </m.span>
            ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

/** Waiting for your person: your can taps its foot (CSS loop, off under reduced motion). */
export function FootTapCan({ who = 'you', size = 64, mood = 'idle' }: { who?: 'you' | 'them'; size?: number; mood?: CanMood }) {
  return (
    <div className="relative inline-flex flex-col items-center" aria-hidden>
      <div className="zip-foot-tap">
        <CanBuddy who={who} size={size} mood={mood} facing="right" interactive={false} />
      </div>
      <svg viewBox="0 0 40 6" className="-mt-0.5 w-10 overflow-visible">
        <path className="zip-tap-mark" d="M4 4 H12 M28 4 H36" stroke="var(--faint)" strokeWidth={1.6} strokeLinecap="round" style={{ transformOrigin: '20px 4px' }} />
      </svg>
    </div>
  );
}

/**
 * Tug-of-war: your can on the left, theirs on the right, a string between and a heart knot that
 * slides toward whoever took the round (`lean` −1 = all the way to you, +1 = to them, 0 = tie).
 * One-shot, ~1s, after `delay` seconds. Still (already settled) under reduced motion.
 */
export function TugOfWar({ lean, delay = 0.4, moodYou, moodThem }: { lean: number; delay?: number; moodYou: CanMood; moodThem: CanMood }) {
  const reduce = useReducedMotion();
  const l = Math.max(-1, Math.min(1, lean));
  const off = l * 34; // % of the track
  const tie = l === 0;
  const sagFrom = 'M0 12 Q100 26 200 12';
  const sagTo = tie ? 'M0 12 Q100 16 200 12' : `M0 12 Q${100 + l * 60} 13 200 12`;
  return (
    <div className="flex w-full items-end" aria-hidden>
      <m.div
        initial={false}
        animate={reduce ? undefined : { x: l < 0 ? -4 : l > 0 ? 6 : 0, rotate: l < 0 ? -5 : l > 0 ? 4 : 0 }}
        transition={{ type: 'spring', stiffness: 200, damping: 18, delay }}
      >
        <CanBuddy who="you" size={60} mood={moodYou} facing="right" interactive={false} />
      </m.div>
      <div className="relative -mx-1 flex-1" style={{ marginBottom: 60 * 0.42 - 12 }}>
        <svg viewBox="0 0 200 24" preserveAspectRatio="none" className="block h-6 w-full overflow-visible">
          <m.path
            initial={reduce ? false : { d: sagFrom }}
            animate={{ d: sagTo }}
            transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 180, damping: 20, delay }}
            fill="none"
            stroke="var(--latte)"
            strokeWidth={2.5}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {/* the knot; full-width wrapper so x% is a share of the track */}
        <m.div
          className="pointer-events-none absolute inset-x-0 top-0 flex h-6 items-center justify-center"
          initial={reduce ? false : { x: '0%' }}
          animate={{ x: `${off}%` }}
          transition={reduce ? { duration: 0 } : { duration: 0.9, ease: [0.32, 0.72, 0, 1], delay }}
        >
          <m.svg
            viewBox="-6 -7 12 11"
            className="size-5 overflow-visible"
            initial={reduce ? false : { scale: 0.6 }}
            animate={{ scale: tie ? [0.6, 1.2, 1] : 1 }}
            transition={{ duration: 0.6, delay: delay + (tie ? 0.3 : 0.6), ease: [0.32, 0.72, 0, 1] }}
          >
            <path
              d={KNOT_PATH}
              fill={l < 0 ? 'var(--you)' : l > 0 ? 'var(--them)' : 'var(--butter)'}
              stroke="var(--surface)"
              strokeWidth={0.9}
            />
          </m.svg>
        </m.div>
      </div>
      <m.div
        initial={false}
        animate={reduce ? undefined : { x: l > 0 ? 4 : l < 0 ? -6 : 0, rotate: l > 0 ? 5 : l < 0 ? -4 : 0 }}
        transition={{ type: 'spring', stiffness: 200, damping: 18, delay }}
      >
        <CanBuddy who="them" size={60} mood={moodThem} facing="left" interactive={false} />
      </m.div>
    </div>
  );
}
