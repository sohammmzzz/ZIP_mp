'use client';
/** Small shared pieces of the race UI. */
import { AnimatePresence, animate, m, useReducedMotion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { Avatar } from '@/components/ui/Avatar';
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

/** Partner's live progress (broadcast, ~4/s): "🍓 Arya ▓▓▓▓░░ 58%". */
export function PartnerProgress({ emoji, name, pct, done, label }: { emoji: string; name: string; pct: number; done?: boolean; label?: string }) {
  const p = Math.round(Math.max(0, Math.min(1, done ? 1 : pct)) * 100);
  return (
    <div className="flex items-center gap-2 px-5" aria-label={`${name} progress ${p}%`}>
      <span className="text-[18px] leading-none" aria-hidden>
        {emoji}
      </span>
      <span className="w-16 truncate text-[13px] text-muted">{name}</span>
      <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
        <m.div
          className="absolute inset-y-0 left-0 origin-left rounded-full bg-them"
          style={{ width: '100%' }}
          initial={false}
          animate={{ scaleX: p / 100 }}
          transition={{ duration: dur.base, ease: ease.standard }}
        />
      </div>
      <span className="w-12 text-right text-[13px] tabular text-them-ink">{label ?? `${p}%`}</span>
    </div>
  );
}

/** Two players' avatars with names, readiness and presence. */
export function PlayerChip({ emoji, name, who, ready, status }: {
  emoji: string;
  name: string;
  who: 'you' | 'them';
  ready?: boolean;
  status?: 'online' | 'playing' | 'offline';
}) {
  const reduce = useReducedMotion();
  return (
    <div className="flex flex-col items-center gap-2">
      <Avatar emoji={emoji} name={name} size="lg" who={who} status={status} />
      <span className="max-w-28 truncate text-[15px] text-ink">{name}</span>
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
