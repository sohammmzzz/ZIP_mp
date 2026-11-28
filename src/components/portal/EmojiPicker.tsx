'use client';

import { m } from 'motion/react';
import { cx } from '@/components/ui/cx';
import { haptic } from '@/lib/haptics';
import { spring } from '@/styles/motion';

export const EMOJI_CHOICES = ['🌙', '🦦', '🐢', '🍓', '☕', '🌻', '🐝', '🦊', '🐧', '🍑', '🌷', '🐻', '🐸', '🍋', '🌈', '🐱', '🐶', '🦋', '🍵', '🧸', '🌊', '🍄', '⭐', '🐌'];

/** A calm grid of emoji (radio group, ≥48px targets). */
export function EmojiPicker({ value, onChange, label = 'pick an emoji' }: { value: string; onChange: (e: string) => void; label?: string }) {
  const choices = EMOJI_CHOICES.includes(value) ? EMOJI_CHOICES : [value, ...EMOJI_CHOICES.slice(0, -1)];
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-6 gap-2">
      {choices.map((e) => {
        const on = e === value;
        return (
          <m.button
            key={e}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={e}
            whileTap={{ scale: 0.9 }}
            animate={{ scale: on ? 1.08 : 1, rotate: on ? -6 : 0 }}
            transition={spring.snappy}
            onClick={() => {
              haptic('press');
              onChange(e);
            }}
            className={cx(
              'flex aspect-square min-h-12 items-center justify-center rounded-2xl text-[26px] tap transition-colors duration-150',
              on ? 'bg-you-soft ring-2 ring-you/60' : 'bg-surface-2 active:bg-line/60',
            )}
          >
            <span aria-hidden>{e}</span>
          </m.button>
        );
      })}
    </div>
  );
}
