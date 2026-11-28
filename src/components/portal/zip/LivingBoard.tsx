'use client';

import { useEffect, useId, useRef } from 'react';
import { KNOT_PATH } from '@/components/brand/Can';
import { cx } from '@/components/ui/cx';
import { useCalmMotion } from '../MotionPrefs';

/**
 * A living 5×5 Zip board: the string draws itself from 1 to 5 through every cell, a heart knot
 * ties at the end, it rests, fades, and starts again (one slow loop, ~11s).
 *
 * One rAF writes attributes directly (no React renders per frame). It pauses offscreen and while
 * the tab is hidden, and shows the finished board, still, under reduced motion.
 */
const N = 5;
const C = 20; // cell size in viewBox units
const PATH = [0, 1, 2, 3, 4, 9, 8, 7, 6, 5, 10, 15, 20, 21, 16, 11, 12, 13, 14, 19, 18, 17, 22, 23, 24];
/** [cell, step index in PATH] */
const CHECKPOINTS: Array<[number, number]> = [
  [0, 0],
  [6, 8],
  [21, 13],
  [14, 18],
  [24, 24],
];
const WALLS: Array<[number, number, number, number]> = [
  // between 15|16 (vertical edge) and 7/12 (horizontal edge)
  [20, 61, 20, 79],
  [41, 40, 59, 40],
];
const pt = (i: number) => ({ x: (i % N) * C + C / 2, y: Math.floor(i / N) * C + C / 2 });
const D = PATH.map((i, k) => `${k ? 'L' : 'M'}${pt(i).x} ${pt(i).y}`).join('');
let CELLS = '';
for (let i = 0; i < N * N; i++) {
  const x = (i % N) * C + 1.2;
  const y = Math.floor(i / N) * C + 1.2;
  CELLS += `M${x + 4} ${y}h${C - 10.4}q4 0 4 4v${C - 10.4}q0 4 -4 4h${-(C - 10.4)}q-4 0 -4 -4v${-(C - 10.4)}q0 -4 4 -4z`;
}

const DRAW_MS = 6400;
const HOLD_MS = 2600;
const FADE_MS = 900;
const REST_MS = 900;
const CYCLE = DRAW_MS + HOLD_MS + FADE_MS + REST_MS;
const SEGS = PATH.length - 1;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export function LivingBoard({ width = 120, who = 'you', className }: { width?: number; who?: 'you' | 'them'; className?: string }) {
  const calm = useCalmMotion();
  const uid = useId().replace(/:/g, '');
  const rootRef = useRef<SVGSVGElement>(null);
  const threadRef = useRef<SVGGElement>(null);
  const lineRef = useRef<SVGPathElement>(null);
  const fibreRef = useRef<SVGPathElement>(null);
  const headRef = useRef<SVGCircleElement>(null);
  const knotRef = useRef<SVGGElement>(null);
  const cpRefs = useRef<(SVGCircleElement | null)[]>([]);
  const color = who === 'you' ? 'var(--you)' : 'var(--them)';
  const soft = who === 'you' ? 'var(--you-soft)' : 'var(--them-soft)';

  useEffect(() => {
    const root = rootRef.current;
    const line = lineRef.current;
    const head = headRef.current;
    const knot = knotRef.current;
    const thread = threadRef.current;
    if (!root || !line || !head || !knot || !thread) return;

    const paint = (steps: number, fade: number, knotK: number) => {
      // steps: 0..SEGS along the path (fractional)
      const off = String(1 - steps / SEGS);
      line.style.strokeDashoffset = off;
      if (fibreRef.current) fibreRef.current.style.strokeDashoffset = off;
      const i = Math.min(SEGS - 1, Math.floor(steps));
      const f = steps - i;
      const a = pt(PATH[i]);
      const b = pt(PATH[Math.min(SEGS, i + 1)]);
      head.setAttribute('cx', String(a.x + (b.x - a.x) * f));
      head.setAttribute('cy', String(a.y + (b.y - a.y) * f));
      head.style.opacity = steps >= SEGS ? '0' : '1';
      thread.style.opacity = String(1 - fade);
      knot.style.opacity = String(Math.min(1, knotK * 1.6) * (1 - fade));
      const s = knotK <= 0 ? 0.4 : 0.4 + 0.6 * Math.min(1, knotK) + Math.sin(Math.min(1, knotK) * Math.PI) * 0.18;
      knot.setAttribute('transform', `translate(${pt(24).x} ${pt(24).y}) scale(${(s * 1.05).toFixed(3)})`);
      CHECKPOINTS.forEach(([, at], k) => {
        const el = cpRefs.current[k];
        if (!el) return;
        const on = steps >= at - 0.001 && fade < 0.5;
        el.setAttribute('fill', on ? soft : 'var(--ink)');
        el.setAttribute('stroke', on ? color : 'none');
        const label = el.nextElementSibling as SVGTextElement | null;
        label?.setAttribute('fill', on ? (who === 'you' ? 'var(--you-ink)' : 'var(--them-ink)') : 'var(--bg)');
      });
    };

    if (calm) {
      paint(SEGS, 0, 1);
      return;
    }

    let raf = 0;
    let visible = true;
    let t0 = performance.now();
    let pausedAt: number | null = null;

    const frame = (now: number) => {
      const t = (now - t0) % CYCLE;
      if (t < DRAW_MS) paint(ease(t / DRAW_MS) * SEGS, 0, 0);
      else if (t < DRAW_MS + HOLD_MS) paint(SEGS, 0, Math.min(1, (t - DRAW_MS) / 520));
      else if (t < DRAW_MS + HOLD_MS + FADE_MS) paint(SEGS, (t - DRAW_MS - HOLD_MS) / FADE_MS, 1);
      else paint(0, 1, 0);
      raf = requestAnimationFrame(frame);
    };
    const start = () => {
      if (raf || !visible || document.hidden) return;
      if (pausedAt != null) t0 += performance.now() - pausedAt;
      pausedAt = null;
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      if (!raf) return;
      cancelAnimationFrame(raf);
      raf = 0;
      pausedAt = performance.now();
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) start();
      else stop();
    });
    io.observe(root);
    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener('visibilitychange', onVis);
    start();
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      cancelAnimationFrame(raf);
    };
  }, [calm, color, soft, who]);

  const S = N * C;
  return (
    <svg ref={rootRef} width={width} height={width} viewBox="-4 -4 108 108" className={cx('overflow-visible', className)} aria-hidden fill="none">
      <defs>
        <pattern id={`lb-fibre-${uid}`} width={4} height={4} patternUnits="userSpaceOnUse" patternTransform="rotate(38)">
          <rect width={1.3} height={4} fill="var(--surface)" />
        </pattern>
      </defs>
      <rect x={-2.5} y={-2.5} width={S + 5} height={S + 5} rx={10} fill="var(--surface)" stroke="var(--line)" strokeWidth={0.8} />
      <path d={CELLS} fill="var(--bg)" stroke="var(--line)" strokeWidth={0.5} />
      {WALLS.map(([x1, y1, x2, y2], i) => (
        <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--wall)" strokeOpacity={0.85} strokeWidth={2.4} strokeLinecap="round" />
      ))}
      <g ref={threadRef} strokeLinecap="round" strokeLinejoin="round">
        <path ref={lineRef} d={D} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1} stroke={color} strokeWidth={6.5} />
        <path ref={fibreRef} d={D} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1} stroke={`url(#lb-fibre-${uid})`} strokeOpacity={0.3} strokeWidth={5} />
        <circle ref={headRef} r={4.2} cx={pt(0).x} cy={pt(0).y} fill={color} stroke="var(--surface)" strokeWidth={1.4} />
      </g>
      {CHECKPOINTS.map(([cell], k) => (
        <g key={cell} transform={`translate(${pt(cell).x} ${pt(cell).y})`}>
          <circle
            ref={(el) => {
              cpRefs.current[k] = el;
            }}
            r={6.4}
            fill="var(--ink)"
            strokeWidth={1.4}
          />
          <text textAnchor="middle" dominantBaseline="central" y={0.4} fontSize={7.6} fontWeight={600} fill="var(--bg)" style={{ fontFamily: 'var(--font-display)' }}>
            {k + 1}
          </text>
        </g>
      ))}
      <g ref={knotRef} style={{ opacity: 0 }} transform={`translate(${pt(24).x} ${pt(24).y})`}>
        <path d={KNOT_PATH} fill={color} stroke="var(--surface)" strokeWidth={0.7} />
      </g>
    </svg>
  );
}
