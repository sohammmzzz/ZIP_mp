'use client';

import Link from 'next/link';
import { m, type HTMLMotionProps } from 'motion/react';
import type { ComponentProps, ReactNode } from 'react';
import { t } from '@/styles/motion';
import { cx } from './cx';
import { Icon, type IconName } from './Icon';

export type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'ghost' | 'quiet';
export type ButtonSize = 'sm' | 'md' | 'lg';

const base =
  'relative inline-flex select-none items-center justify-center gap-2 font-medium tap whitespace-nowrap ' +
  'transition-[background-color,color,box-shadow,opacity] duration-150 disabled:opacity-45 disabled:pointer-events-none';

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-ink text-bg shadow-soft',
  secondary: 'bg-surface text-ink border border-line shadow-soft',
  soft: 'bg-surface-2 text-ink',
  ghost: 'bg-transparent text-ink',
  quiet: 'bg-transparent text-muted underline-offset-4 decoration-line',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'h-11 min-w-11 px-4 text-[15px] rounded-full', // 44px: minimum target
  md: 'h-12 min-w-12 px-5 text-base rounded-full',
  lg: 'h-[54px] px-6 text-[17px] rounded-[18px]', // ≥52px primary actions in the thumb zone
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

/** Pressable button: scales to 0.97 on press (§3.3 #18). */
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
  ...rest
}: ButtonProps) {
  return (
    <m.button
      type={type}
      whileTap={{ scale: 0.97 }}
      transition={t.press}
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
    <Link className={buttonClasses({ variant, size, block, className: cx('active:scale-[0.97] transition-transform', className) })} {...rest}>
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
  ...rest
}: { icon: IconName; label: string; size?: number; variant?: ButtonVariant; badge?: ReactNode } & Omit<HTMLMotionProps<'button'>, 'children'>) {
  return (
    <m.button
      type="button"
      aria-label={label}
      title={label}
      whileTap={{ scale: 0.94 }}
      transition={t.press}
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
        <span className="absolute -top-1 -right-1 rounded-full bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-muted ring-1 ring-line">
          {badge}
        </span>
      )}
    </m.button>
  );
}
