'use client';

import { m } from 'motion/react';
import { cx } from '@/components/ui/cx';
import { formatDuration } from '../lib/time';
import type { BucketAvg, WeekBucket } from '../lib/stats';
import { useCalmMotion } from '../MotionPrefs';

/** Head-to-head: one rounded bar split rose (you) · line (ties) · periwinkle (them). */
export function HeadToHeadBar({ me, them, ties, myName, theirName }: { me: number; them: number; ties: number; myName: string; theirName: string }) {
  const calm = useCalmMotion();
  const total = me + them + ties;
  const pct = (n: number) => (total ? (n / total) * 100 : 0);
  const seg = (w: number, cls: string, delay: number) => (
    <m.span
      className={cx('block h-full origin-left', cls)}
      style={{ width: `${w}%` }}
      initial={calm ? false : { scaleX: 0 }}
      animate={{ scaleX: 1 }}
      transition={{ duration: 0.6, delay, ease: [0.2, 0, 0, 1] }}
    />
  );
  return (
    <div>
      <div className="flex items-baseline justify-between text-[15px]">
        <span className="text-you-ink">
          you <b className="font-display text-[22px] font-soft tabular">{me}</b>
        </span>
        {ties > 0 && <span className="text-[13px] text-muted">{ties} {ties === 1 ? 'tie' : 'ties'}</span>}
        <span className="text-them-ink">
          <b className="font-display text-[22px] font-soft tabular">{them}</b> {theirName}
        </span>
      </div>
      <div
        className="mt-2 flex h-3 overflow-hidden rounded-full bg-surface-2"
        role="img"
        aria-label={`${myName} ${me} wins, ${theirName} ${them} wins, ${ties} ties`}
      >
        {total ? (
          <>
            {seg(pct(me), 'bg-you', 0.05)}
            {seg(pct(ties), 'bg-faint/60', 0.15)}
            {seg(pct(them), 'bg-them', 0.25)}
          </>
        ) : null}
      </div>
    </div>
  );
}

/** Match wins per week: paired bars, last 8 weeks. */
export function WeeklyChart({ weeks }: { weeks: WeekBucket[] }) {
  const calm = useCalmMotion();
  const max = Math.max(1, ...weeks.flatMap((w) => [w.me, w.them]));
  const H = 64;
  const gw = 300 / weeks.length;
  const bw = Math.min(10, gw / 3);
  const label = (iso: string) => {
    const [, mo, d] = iso.split('-').map(Number);
    return `${d}/${mo}`;
  };
  return (
    <figure>
      <svg viewBox={`0 0 300 ${H + 18}`} className="w-full" role="img" aria-label={`wins per week: ${weeks.map((w) => `${label(w.weekStart)} you ${w.me}, them ${w.them}`).join('; ')}`}>
        <line x1={0} x2={300} y1={H + 0.5} y2={H + 0.5} stroke="var(--line)" />
        {weeks.map((w, i) => {
          const x = i * gw + gw / 2;
          const hm = (w.me / max) * (H - 6);
          const ht = (w.them / max) * (H - 6);
          return (
            <g key={w.weekStart}>
              <m.rect
                x={x - bw - 1}
                y={H - hm}
                height={hm}
                width={bw}
                rx={Math.min(bw / 2, hm / 2)}
                fill="var(--you)"
                style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}
                initial={calm ? false : { scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ duration: 0.5, delay: i * 0.04, ease: [0.2, 0, 0, 1] }}
              />
              <m.rect
                x={x + 1}
                y={H - ht}
                height={ht}
                width={bw}
                rx={Math.min(bw / 2, ht / 2)}
                fill="var(--them)"
                style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}
                initial={calm ? false : { scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ duration: 0.5, delay: i * 0.04 + 0.05, ease: [0.2, 0, 0, 1] }}
              />
              {i % 2 === 1 || weeks.length <= 6 ? (
                <text x={x} y={H + 14} textAnchor="middle" fontSize={9} fill="var(--muted)">
                  {label(w.weekStart)}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

/** Average solve time per grid size × difficulty, you vs them. */
export function BucketBars({ rows, theirName }: { rows: BucketAvg[]; theirName: string }) {
  const calm = useCalmMotion();
  const max = Math.max(1, ...rows.flatMap((r) => [r.myAvgMs ?? 0, r.theirAvgMs ?? 0]));
  const bar = (ms: number | null, cls: string, delay: number) => (
    <div className="flex items-center gap-2">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
        {ms != null && (
          <m.div
            className={cx('h-full origin-left rounded-full', cls)}
            style={{ width: `${(ms / max) * 100}%` }}
            initial={calm ? false : { scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 0.55, delay, ease: [0.2, 0, 0, 1] }}
          />
        )}
      </div>
      <span className="w-12 text-right font-mono text-[12px] tabular text-muted">{formatDuration(ms)}</span>
    </div>
  );
  return (
    <div className="flex flex-col gap-3">
      {rows.map((r, i) => (
        <div key={r.key} className="grid grid-cols-[76px_1fr] items-center gap-3">
          <span className="text-[13px] text-ink">
            {r.gridSize}×{r.gridSize} <span className="text-muted">{r.difficulty}</span>
          </span>
          <div className="flex flex-col gap-1" aria-label={`${r.key}: you ${formatDuration(r.myAvgMs)}, ${theirName} ${formatDuration(r.theirAvgMs)}`}>
            {bar(r.myAvgMs, 'bg-you', i * 0.05)}
            {bar(r.theirAvgMs, 'bg-them', i * 0.05 + 0.05)}
          </div>
        </div>
      ))}
    </div>
  );
}
