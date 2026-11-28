import { brand } from '@/config/brand';
import { cx } from '@/components/ui/cx';
import { Can, KNOT_PATH, canDims, leanPoint } from './Can';

export interface LogoMarkProps {
  /** Rendered width in px (height follows the 120×72 aspect). */
  width?: number;
  className?: string;
  title?: string;
  face?: boolean;
}

// Rest pose (DESIGN §1.3): the cans lean in a touch and glance at each other; the string sags.
const W = 26;
const H = 32;
const TOP = 24;
const LEAN = 3;
const YOU = canDims(24, TOP, W, H, 'right');
const THEM = canDims(96, TOP, W, H, 'left');
const A = leanPoint(YOU, YOU.hole, LEAN);
const B = leanPoint(THEM, THEM.hole, -LEAN);
const MID = { x: 60, y: Math.max(A.y, B.y) + 6.5 };
const CTRL = { x: 2 * MID.x - (A.x + B.x) / 2, y: 2 * MID.y - (A.y + B.y) / 2 };
const r2 = (v: number) => Math.round(v * 100) / 100;
const STRING = `M${r2(A.x)} ${r2(A.y)} Q${r2(CTRL.x)} ${r2(CTRL.y)} ${r2(B.x)} ${r2(B.y)}`;

/** The tincan mark: two realistic little cans, a sagging string and a small heart knot. */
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
      <ellipse cx={24} cy={57} rx={13.5} ry={2.2} fill="var(--can-lo)" opacity={0.12} />
      <ellipse cx={96} cy={57} rx={13.5} ry={2.2} fill="var(--can-lo)" opacity={0.12} />
      <Can cx={24} top={TOP} w={W} h={H} tone="var(--you)" face={face} facing="right" lean={LEAN} />
      <Can cx={96} top={TOP} w={W} h={H} tone="var(--them)" face={face} facing="left" lean={-LEAN} />
      <path d={STRING} stroke="var(--latte)" strokeWidth={1.8} strokeLinecap="round" />
      <g transform={`translate(${MID.x} ${r2(MID.y)}) scale(0.82)`}>
        <path d={KNOT_PATH} stroke="var(--you)" strokeWidth={2.2} strokeLinejoin="round" fill="var(--bg)" />
      </g>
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
