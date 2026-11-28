'use client';

import Link from 'next/link';
import { m, type HTMLMotionProps } from 'motion/react';
import type { ComponentProps, ReactNode } from 'react';
import { haptic } from '@/lib/haptics';
import { t } from '@/styles/motion';
import { cx } from './cx';
import { Icon, type IconName } from './Icon';

export type ButtonVariant = 'primary' | 'blush' | 'secondary' | 'soft' | 'ghost' | 'quiet';
export type ButtonSize = 'sm' | 'md' | 'lg';

const base =
  'relative inline-flex select-none items-center justify-center gap-2 font-medium tap no-select whitespace-nowrap ' +
  'tracking-[0.005em] transition-[background-color,color,box-shadow,opacity] duration-150 ' +
  'disabled:opacity-45 disabled:pointer-events-none';

/**
 * Variants (DESIGN.md §2): primary is cocoa ink on paper (`bg-ink text-bg`), with a soft inner
 * highlight so it reads as a pressable object. `blush` is a pink fill with *dark ink* text (white on
 * pink fails contrast). Secondary is cream with a hairline.
 */
const variants: Record<ButtonVariant, string> = {
  primary: 'bg-ink text-bg btn-gloss active:bg-[color-mix(in_oklab,var(--ink)_88%,var(--you))]',
  blush: 'bg-you text-ink btn-gloss active:bg-[color-mix(in_oklab,var(--you)_88%,var(--ink))]',
  secondary: 'bg-surface text-ink border border-line btn-gloss-card active:bg-surface-2',
  soft: 'bg-surface-2 text-ink btn-gloss-soft active:bg-[color-mix(in_oklab,var(--surface-2)_85%,var(--latte))]',
  ghost: 'bg-transparent text-ink active:bg-surface-2/80',
  quiet: 'bg-transparent text-muted underline-offset-4 decoration-line active:text-ink',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'h-11 min-w-11 px-4 text-[15px] rounded-full', // 44px: minimum target
  md: 'h-12 min-w-12 px-5 text-base rounded-full',
  lg: 'h-[56px] px-6 text-[17px] rounded-[20px]', // ≥52px primary actions in the thumb zone
};

export function buttonClasses({
  variant = 'primary',
  size = 'md',
  block = false,
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  className?: string;
} = {}) {
  return cx(base, variants[variant], sizes[size], block && 'w-full', className);
}

interface CommonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  icon?: IconName;
  iconRight?: IconName;
  loading?: boolean;
  children?: ReactNode;
}

export type ButtonProps = CommonProps & Omit<HTMLMotionProps<'button'>, 'children'>;

function Dots() {
  return (
    <span className="inline-flex items-center gap-1" aria-hidden>
      {[0, 1, 2].map((i) => (
        <m.span
          key={i}
          className="size-1.5 rounded-full bg-current"
          animate={{ opacity: [0.25, 1, 0.25] }}
          transition={{ duration: 1.1, repeat: Infinity, delay: i * 0.15, ease: 'easeInOut' }}
        />
      ))}
    </span>
  );
}

/** Press squash: down to .97 within 80ms, back with a tiny spring. */
const PRESS = { scale: 0.97, transition: t.press };
const RELEASE = { type: 'spring', stiffness: 600, damping: 22 } as const;

/** Pressable button: squashes to 0.97 on press with a haptic tick (§3.3 #18). */
export function Button({
  variant = 'primary',
  size = 'md',
  block,
  icon,
  iconRight,
  loading,
  children,
  className,
  disabled,
  type = 'button',
  onPointerDown,
  ...rest
}: ButtonProps) {
  return (
    <m.button
      type={type}
      whileTap={PRESS}
      transition={RELEASE}
      onPointerDown={(e) => {
        haptic('press');
        onPointerDown?.(e);
      }}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses({ variant, size, block, className })}
      {...rest}
    >
      {loading ? (
        <Dots />
      ) : (
        <>
          {icon && <Icon name={icon} size={size === 'sm' ? 18 : 20} />}
          {children}
          {iconRight && <Icon name={iconRight} size={size === 'sm' ? 18 : 20} />}
        </>
      )}
    </m.button>
  );
}

export type ButtonLinkProps = CommonProps & Omit<ComponentProps<typeof Link>, 'children'>;

/** A next/link styled as a button (no motion; links navigate instantly). */
export function ButtonLink({ variant = 'primary', size = 'md', block, icon, iconRight, children, className, ...rest }: ButtonLinkProps) {
  return (
    <Link className={buttonClasses({ variant, size, block, className: cx('press', className) })} {...rest}>
      {icon && <Icon name={icon} size={size === 'sm' ? 18 : 20} />}
      {children}
      {iconRight && <Icon name={iconRight} size={size === 'sm' ? 18 : 20} />}
    </Link>
  );
}

/** Round icon button (56px default for the game thumb row). */
export function IconButton({
  icon,
  label,
  size = 56,
  variant = 'secondary',
  className,
  badge,
  onPointerDown,
  ...rest
}: { icon: IconName; label: string; size?: number; variant?: ButtonVariant; badge?: ReactNode } & Omit<HTMLMotionProps<'button'>, 'children'>) {
  return (
    <m.button
      type="button"
      aria-label={label}
      title={label}
      whileTap={{ scale: 0.92, transition: t.press }}
      transition={RELEASE}
      onPointerDown={(e) => {
        haptic('press');
        onPointerDown?.(e);
      }}
      style={{ width: size, height: size }}
      className={cx(
        'relative inline-flex items-center justify-center rounded-full tap disabled:opacity-40 disabled:pointer-events-none',
        variants[variant],
        className,
      )}
      {...rest}
    >
      <Icon name={icon} size={Math.round(size * 0.42)} />
      {badge != null && (
        <span className="absolute -top-1 -right-1 min-w-5 rounded-full bg-butter px-1.5 py-0.5 text-center text-[11px] font-medium leading-tight text-ink ring-2 ring-bg tabular">
          {badge}
        </span>
      )}
    </m.button>
  );
}
