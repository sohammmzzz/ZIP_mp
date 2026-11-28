'use client';

import { m, useSpring, useTransform } from 'motion/react';
import { useEffect } from 'react';
import { cx } from '@/components/ui/cx';
import { useCalmMotion } from '../MotionPrefs';
import { CountUp } from './CountUp';

const L = 16;
const R = 284;
const MID = 150;
const Y = 18;

/** Where the knot rests: centred when level, sliding toward whoever leads. */
export function knotX(me: number, them: number): number {
  const total = me + them;
  if (!total) return MID;
  const lead = (me - them) / total; // +1 = all mine
  return MID - lead * (MID - L - 26);
}

/**
 * Tug-of-war head-to-head: one string between your blush can-end and their sage can-end, with a
 * butter knot that slides (spring) toward whoever's ahead. Each side's rope is tinted its colour.
 */
export function TugString({
  me,
  them,
  ties = 0,
  myName = 'you',
  theirName,
  compact,
  className,
}: {
  me: number;
  them: number;
  ties?: number;
  myName?: string;
  theirName: string;
  compact?: boolean;
  className?: string;
}) {
  const calm = useCalmMotion();
  const target = knotX(me, them);
  const x = useSpring(MID, { stiffness: 110, damping: 19 });

  useEffect(() => {
    if (calm) {
      x.jump(target);
      return;
    }
    const id = setTimeout(() => x.set(target), 280);
    return () => clearTimeout(id);
  }, [calm, target, x]);

  // a whisper of sag on each side of the knot
  const left = useTransform(x, (k) => `M${L} ${Y} Q${(L + k) / 2} ${Y + 3.2} ${k} ${Y + 2}`);
  const right = useTransform(x, (k) => `M${k} ${Y + 2} Q${(k + R) / 2} ${Y + 3.2} ${R} ${Y}`);
  const tailA = useTransform(x, (k) => `M${k - 1} ${Y + 6} q-3 5 -6 7`);
  const tailB = useTransform(x, (k) => `M${k + 1} ${Y + 6} q3 4 7 5`);

  const lead = me === them ? 'level' : me > them ? `${myName} ahead` : `${theirName} ahead`;

  return (
    <div className={cx('w-full', className)}>
      <div className={cx('flex items-baseline justify-between', compact ? 'text-[14px]' : 'text-[15px]')}>
        <span className="text-you-ink">
          you <CountUp value={me} className={cx('font-display font-soft', compact ? 'text-[20px]' : 'text-[24px]')} />
        </span>
        {ties > 0 && (
          <span className="text-[12px] text-muted">
            {ties} {ties === 1 ? 'tie' : 'ties'}
          </span>
        )}
        <span className="max-w-[55%] truncate text-right text-them-ink">
          <CountUp value={them} className={cx('font-display font-soft', compact ? 'text-[20px]' : 'text-[24px]')} /> {theirName}
        </span>
      </div>
      <svg
        viewBox="0 0 300 36"
        className="mt-1 block w-full overflow-visible"
        role="img"
        aria-label={`${myName} ${me}, ${theirName} ${them}${ties ? `, ${ties} ties` : ''}. ${lead}.`}
      >
        {/* centre line in the sand */}
        <line x1={MID} x2={MID} y1={6} y2={32} stroke="var(--line)" strokeWidth={1.5} strokeDasharray="2 3" strokeLinecap="round" />
        {/* rope: base latte, tinted per side */}
        <m.path d={left} stroke="var(--latte)" strokeWidth={3} strokeLinecap="round" fill="none" />
        <m.path d={right} stroke="var(--latte)" strokeWidth={3} strokeLinecap="round" fill="none" />
        <m.path d={left} stroke="var(--you)" strokeOpacity={0.55} strokeWidth={3} strokeLinecap="round" fill="none" />
        <m.path d={right} stroke="var(--them)" strokeOpacity={0.55} strokeWidth={3} strokeLinecap="round" fill="none" />
        {/* can-ends */}
        <g>
          <rect x={L - 12} y={Y - 9} width={13} height={18} rx={3} fill="var(--you)" />
          <rect x={L - 12} y={Y - 9} width={13} height={3.5} rx={1.5} fill="var(--you-ink)" opacity={0.35} />
        </g>
        <g>
          <rect x={R - 1} y={Y - 9} width={13} height={18} rx={3} fill="var(--them)" />
          <rect x={R - 1} y={Y - 9} width={13} height={3.5} rx={1.5} fill="var(--them-ink)" opacity={0.35} />
        </g>
        {/* knot */}
        <m.path d={tailA} stroke="var(--latte)" strokeWidth={2} strokeLinecap="round" fill="none" />
        <m.path d={tailB} stroke="var(--latte)" strokeWidth={2} strokeLinecap="round" fill="none" />
        <m.circle cx={x} cy={Y + 2} r={6.5} fill="var(--butter)" stroke="var(--latte)" strokeWidth={2} />
        <m.circle cx={x} cy={Y} r={1.6} fill="var(--surface)" opacity={0.8} />
      </svg>
    </div>
  );
}
