import { brand } from '@/config/brand';
import { cx } from '@/components/ui/cx';
import { Can, KNOT_PATH } from './Can';

export interface LogoMarkProps {
  /** Rendered width in px (height follows the 120×72 aspect). */
  width?: number;
  className?: string;
  title?: string;
  face?: boolean;
}

/** The tincan mark: two little cans, a curved string and a small heart knot. */
export function LogoMark({ width = 120, className, title = brand.name, face = true }: LogoMarkProps) {
  return (
    <svg
      width={width}
      height={(width * 72) / 120}
      viewBox="0 0 120 72"
      className={className}
      role="img"
      aria-label={title}
      fill="none"
    >
      <path d="M37 45 C50 55 70 55 83 45" stroke="var(--ink)" strokeWidth={1.8} strokeLinecap="round" />
      <g transform="translate(60 51.6) scale(0.82)">
        <path d={KNOT_PATH} stroke="var(--you)" strokeWidth={2.2} strokeLinejoin="round" fill="var(--bg)" />
      </g>
      <Can cx={24} top={24} w={26} h={32} tone="var(--you)" face={face} />
      <Can cx={96} top={24} w={26} h={32} tone="var(--them)" face={face} />
    </svg>
  );
}

/** Wordmark in Fraunces (SOFT axis). */
export function Wordmark({ className, as: Tag = 'span' }: { className?: string; as?: 'span' | 'h1' | 'div' }) {
  return (
    <Tag className={cx('font-display font-soft tracking-[-0.02em] text-ink', className)} style={{ fontVariationSettings: '"SOFT" 100, "opsz" 72' }}>
      {brand.name}
    </Tag>
  );
}

export function Logo({ className, markWidth = 96 }: { className?: string; markWidth?: number }) {
  return (
    <div className={cx('flex flex-col items-center gap-1', className)}>
      <LogoMark width={markWidth} />
      <Wordmark className="text-[34px] leading-none" />
    </div>
  );
}
