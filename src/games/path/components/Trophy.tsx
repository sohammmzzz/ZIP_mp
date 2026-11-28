import { cx } from '@/components/ui/cx';

/**
 * A little butter trophy cup (personal bests). `empty` draws a faint outline: the shelf is waiting.
 * Pure SVG, token colours only.
 */
export function Trophy({ size = 28, empty, className }: { size?: number; empty?: boolean; className?: string }) {
  const fill = empty ? 'none' : 'var(--butter)';
  const stroke = empty ? 'var(--faint)' : 'var(--latte)';
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={cx('shrink-0', className)} aria-hidden fill="none">
      {/* handles */}
      <path d="M9 9 H5.5 Q4 13 9.5 16 M23 9 H26.5 Q28 13 22.5 16" stroke={stroke} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      {/* cup */}
      <path d="M8.5 6 H23.5 V11 Q23.5 19 16 19.5 Q8.5 19 8.5 11 Z" fill={fill} stroke={stroke} strokeWidth={1.8} strokeLinejoin="round" />
      {!empty && <path d="M11.5 8.5 V11.5 Q11.5 14.5 13.5 16" stroke="var(--surface)" strokeOpacity={0.75} strokeWidth={1.6} strokeLinecap="round" />}
      {/* stem + base */}
      <path d="M16 19.5 V23.5" stroke={stroke} strokeWidth={1.8} strokeLinecap="round" />
      <path d="M10.5 26.5 H21.5 V25 Q21.5 23.5 20 23.5 H12 Q10.5 23.5 10.5 25 Z" fill={fill} stroke={stroke} strokeWidth={1.8} strokeLinejoin="round" />
    </svg>
  );
}
