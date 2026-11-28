'use client';

/**
 * The Zip board (SVG). Layers, bottom → top:
 *   surface · visited-cell tints · grid hairlines · walls · thread (path) · checkpoints · head needle · effects
 *
 * Performance (PLAN §3.6): static layers are memoised and never re-render while drawing; the thread's
 * `d`, its gradient and the needle are written imperatively in a rAF loop (segment grow 90ms,
 * backtrack shrink 120ms). React re-renders once per *step*, never per pointer move.
 */
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Puzzle } from '@/games/path/engine';
import { KNOT_PATH } from '@/components/brand/Can';
import { cx } from '@/components/ui/cx';
import { pathTiming, spring } from '@/styles/motion';
import type { BlockReason, BoardController } from '../hooks/useBoardState';
import { usePathInput, type BoardGeometry } from '../hooks/usePathInput';

const CELL = 100;
const EMPTY: readonly number[] = [];
const PAD = 8;

export type BoardWho = 'you' | 'them';

export interface BoardProps {
  puzzle: Puzzle;
  /** Interactive boards pass a controller from `useBoardState`. */
  controller?: BoardController | null;
  /** Read-only boards (e.g. replays) pass a path instead. */
  path?: readonly number[];
  /** Whose colour the thread uses. */
  who?: BoardWho;
  /** Blocks input (countdown, waiting, gave up). */
  disabled?: boolean;
  /** Dim + droop (gave up). */
  faded?: boolean;
  /** Play the completion flourish when this becomes true (defaults to controller.completed). */
  celebrate?: boolean;
  /** Pulse the next checkpoint's halo after this many ms idle (0 = off). Default 12000. */
  idleNudgeMs?: number;
  className?: string;
  /** Accessible label. */
  label?: string;
}

const center = (size: number, idx: number) => ({
  x: (idx % size) * CELL + CELL / 2,
  y: Math.floor(idx / size) * CELL + CELL / 2,
});

/* ───────────────────────────── static layers ───────────────────────────── */

const GridLayer = memo(function GridLayer({ size }: { size: number }) {
  const S = size * CELL;
  let d = '';
  for (let i = 1; i < size; i++) d += `M${i * CELL} 0V${S}M0 ${i * CELL}H${S}`;
  return <path d={d} stroke="var(--line)" strokeWidth={1.25} vectorEffect="non-scaling-stroke" fill="none" />;
});

const WallLayer = memo(function WallLayer({ puzzle }: { puzzle: Puzzle }) {
  const size = puzzle.size;
  return (
    <g stroke="var(--wall)" strokeWidth={9} strokeLinecap="round">
      {puzzle.walls.map(([a, b]) => {
        const ar = Math.floor(a / size);
        const ac = a % size;
        const br = Math.floor(b / size);
        let x1: number, y1: number, x2: number, y2: number;
        if (ar === br) {
          // horizontal neighbours → vertical wall on the shared edge
          x1 = x2 = Math.max(ac, b % size) * CELL;
          y1 = ar * CELL + 6;
          y2 = (ar + 1) * CELL - 6;
        } else {
          y1 = y2 = Math.max(ar, br) * CELL;
          x1 = ac * CELL + 6;
          x2 = (ac + 1) * CELL - 6;
        }
        return <line key={`${a}-${b}`} data-wall={`${a}-${b}`} x1={x1} y1={y1} x2={x2} y2={y2} />;
      })}
    </g>
  );
});

const TintLayer = memo(function TintLayer({ size, path, color }: { size: number; path: readonly number[]; color: string }) {
  return (
    <g fill={color}>
      {path.map((c) => {
        const x = (c % size) * CELL;
        const y = Math.floor(c / size) * CELL;
        return <rect key={c} className="cell-tint" x={x + 5} y={y + 5} width={CELL - 10} height={CELL - 10} rx={16} />;
      })}
    </g>
  );
});

const Checkpoint = memo(function Checkpoint({
  x,
  y,
  n,
  reached,
  isNext,
  color,
  haloKey,
}: {
  x: number;
  y: number;
  n: number;
  reached: boolean;
  isNext: boolean;
  color: string;
  haloKey: number;
}) {
  const reduce = useReducedMotion();
  return (
    <g transform={`translate(${x} ${y})`}>
      {isNext && haloKey > 0 && (
        <m.circle
          key={haloKey}
          r={29}
          fill={color}
          initial={{ opacity: 0.35, scale: 1 }}
          animate={{ opacity: 0, scale: reduce ? 1 : 1.45 }}
          transition={{ duration: 0.9, ease: 'easeOut' }}
        />
      )}
      <m.g
        initial={false}
        animate={reached && !reduce ? { scale: [1, 1.18, 1] } : { scale: 1 }}
        transition={{ duration: 0.26, ease: 'easeOut' }}
      >
        <circle r={29} fill={reached ? color : 'var(--ink)'} style={{ transition: 'fill 140ms var(--ease-standard)' }} />
        <text
          textAnchor="middle"
          dominantBaseline="central"
          y={1}
          fontSize={n >= 10 ? 30 : 34}
          fontWeight={600}
          fill="var(--bg)"
          style={{ fontFamily: 'var(--font-display)', fontVariationSettings: '"SOFT" 100, "opsz" 36' }}
        >
          {n}
        </text>
      </m.g>
    </g>
  );
});

function CheckpointLayer({
  puzzle,
  reached,
  color,
  haloKey,
}: {
  puzzle: Puzzle;
  reached: number;
  color: string;
  haloKey: number;
}) {
  return (
    <g>
      {puzzle.checkpoints.map((c, k) => {
        const p = center(puzzle.size, c);
        return (
          <Checkpoint key={c} x={p.x} y={p.y} n={k + 1} reached={k < reached} isNext={k === reached} color={color} haloKey={haloKey} />
        );
      })}
    </g>
  );
}

/* ───────────────────────────── thread (imperative) ───────────────────────────── */

function buildD(pts: Array<{ x: number; y: number }>) {
  if (pts.length === 0) return '';
  let d = `M${pts[0].x} ${pts[0].y}`;
  if (pts.length === 1) return d + `L${pts[0].x + 0.01} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) d += `L${pts[i].x} ${pts[i].y}`;
  return d;
}

const easeOut = (t: number) => 1 - (1 - t) * (1 - t) * (1 - t);

/* ───────────────────────────── board ───────────────────────────── */

export function Board({
  puzzle,
  controller,
  path: pathProp,
  who = 'you',
  disabled,
  faded,
  celebrate,
  idleNudgeMs = 12000,
  className,
  label,
}: BoardProps) {
  const size = puzzle.size;
  const S = size * CELL;
  const color = who === 'you' ? 'var(--you)' : 'var(--them)';
  const path = useMemo<readonly number[]>(() => controller?.path ?? pathProp ?? EMPTY, [controller?.path, pathProp]);
  const reached = useMemo(() => {
    if (controller) return controller.reached;
    const set = new Set(puzzle.checkpoints);
    return path.filter((c) => set.has(c)).length;
  }, [controller, path, puzzle.checkpoints]);
  const completed = celebrate ?? controller?.completed ?? false;
  const reduce = useReducedMotion();
  const uid = useId().replace(/:/g, '');
  const gradId = `thread-${uid}`;

  const svgRef = useRef<SVGSVGElement>(null);
  const haloRef = useRef<SVGPathElement>(null);
  const mainRef = useRef<SVGPathElement>(null);
  const sheenRef = useRef<SVGPathElement>(null);
  const headRef = useRef<SVGGElement>(null);
  const gradRef = useRef<SVGLinearGradientElement>(null);
  const prevPath = useRef<readonly number[]>([]);
  const raf = useRef<number>(0);

  /* thread drawing: animate only the last segment */
  const draw = useCallback(
    (pts: Array<{ x: number; y: number }>) => {
      const d = buildD(pts);
      haloRef.current?.setAttribute('d', d);
      mainRef.current?.setAttribute('d', d);
      sheenRef.current?.setAttribute('d', d);
      const head = pts[pts.length - 1];
      const g = gradRef.current;
      if (head && g) {
        const first = pts[0];
        g.setAttribute('x1', String(first.x));
        g.setAttribute('y1', String(first.y));
        // keep a non-zero vector so the gradient renders for a single dot
        g.setAttribute('x2', String(head.x + (head.x === first.x && head.y === first.y ? 1 : 0)));
        g.setAttribute('y2', String(head.y));
      }
      if (headRef.current) {
        if (head) {
          headRef.current.setAttribute('transform', `translate(${head.x} ${head.y})`);
          headRef.current.style.opacity = '1';
        } else headRef.current.style.opacity = '0';
      }
    },
    [],
  );

  useLayoutEffect(() => {
    const prev = prevPath.current;
    const next = path;
    prevPath.current = next;
    cancelAnimationFrame(raf.current);
    const pts = next.map((c) => center(size, c));
    const grew = next.length === prev.length + 1 && prev.every((c, i) => next[i] === c);
    const shrank = next.length === prev.length - 1 && next.every((c, i) => prev[i] === c);
    if (reduce || (!grew && !shrank) || pts.length < 1 || (grew && next.length === 1)) {
      draw(pts);
      return;
    }
    const base = grew ? pts.slice(0, -1) : pts;
    const from = grew ? pts[pts.length - 2] : center(size, prev[prev.length - 1]);
    const to = grew ? pts[pts.length - 1] : pts[pts.length - 1];
    const dur = grew ? pathTiming.segmentMs : pathTiming.backtrackMs;
    const t0 = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / dur);
      const k = easeOut(t);
      const p = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
      draw(grew ? [...base, p] : [...base, p]);
      if (t < 1) raf.current = requestAnimationFrame(tick);
      else draw(pts);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [path, size, reduce, draw]);

  /* blocked feedback: shake the target cell, flash the wall */
  const [nudge, setNudge] = useState<{ cell: number; key: number } | null>(null);
  const onBlocked = useCallback(
    (cell: number, reason: BlockReason, wall?: [number, number]) => {
      setNudge({ cell, key: performance.now() });
      if (reason === 'wall' && wall && !reduce) {
        const el = svgRef.current?.querySelector<SVGLineElement>(`[data-wall="${wall[0]}-${wall[1]}"]`);
        el?.animate([{ strokeWidth: 9, opacity: 1 }, { strokeWidth: 13, opacity: 0.75 }, { strokeWidth: 9, opacity: 1 }], {
          duration: 200,
          easing: 'ease-out',
          delay: 60,
        });
      }
    },
    [reduce],
  );

  /* idle nudge (§3.3 #16): pulse the next checkpoint's halo once after N ms idle; also one beat after reaching one */
  const [haloKey, setHaloKey] = useState(0);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const armIdle = useCallback(() => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    if (!idleNudgeMs || completed || disabled) return;
    idleTimer.current = setTimeout(() => setHaloKey((k) => k + 1), idleNudgeMs);
  }, [idleNudgeMs, completed, disabled]);
  useEffect(() => {
    armIdle();
    return () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
    };
  }, [armIdle, path.length]);
  const lastReached = useRef(reached);
  useEffect(() => {
    if (reached > lastReached.current && reached < puzzle.checkpoints.length) {
      setHaloKey((k) => k + 1);
    }
    lastReached.current = reached;
  }, [reached, puzzle.checkpoints.length]);

  const geometry: BoardGeometry = useMemo(() => ({ size, cell: CELL, pad: PAD }), [size]);
  const handlers = usePathInput({
    svgRef,
    geometry,
    controller,
    disabled: disabled || !controller,
    onBlocked,
  });

  const interactive = !!controller && !disabled && !completed;
  const end = path.length ? center(size, path[path.length - 1]) : null;
  const nudgePos = nudge ? center(size, nudge.cell) : null;

  return (
    <div className={cx('relative w-full', className)}>
      <svg
        ref={svgRef}
        viewBox={`${-PAD} ${-PAD} ${S + PAD * 2} ${S + PAD * 2}`}
        className={cx(
          'board-surface block aspect-square w-full outline-none transition-[opacity,filter] duration-300',
          interactive ? 'cursor-pointer' : 'cursor-default',
          faded && 'opacity-55 saturate-50',
        )}
        role="application"
        aria-roledescription="path puzzle board"
        aria-label={
          label ??
          `${size} by ${size} board, ${puzzle.checkpoints.length} numbers. ${path.length} of ${size * size} cells filled.${
            completed ? ' solved.' : ' use arrow keys to draw, backspace to step back.'
          }`
        }
        tabIndex={controller ? 0 : -1}
        {...(controller ? handlers : {})}
      >
        <defs>
          <linearGradient id={gradId} ref={gradRef} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor={color} stopOpacity={0.62} />
            <stop offset="1" stopColor={color} stopOpacity={1} />
          </linearGradient>
        </defs>

        <rect x={-PAD / 2} y={-PAD / 2} width={S + PAD} height={S + PAD} rx={26} fill="var(--surface)" stroke="var(--line)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        <g style={{ opacity: 0.12 }}>
          <TintLayer size={size} path={path} color={color} />
        </g>
        <GridLayer size={size} />
        <WallLayer puzzle={puzzle} />

        {/* thread */}
        <g
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            transform: faded && !reduce ? 'translateY(4px)' : undefined,
            transition: 'transform 300ms var(--ease-standard)',
          }}
        >
          <path ref={haloRef} stroke={color} strokeOpacity={0.14} strokeWidth={50} />
          <path ref={mainRef} className={cx(completed && !reduce && 'thread-tighten')} stroke={`url(#${gradId})`} strokeWidth={30} />
          <path ref={sheenRef} stroke="var(--surface)" strokeOpacity={0.3} strokeWidth={5} strokeDasharray="1 14" />
        </g>

        <CheckpointLayer puzzle={puzzle} reached={reached} color={color} haloKey={haloKey} />

        {/* head needle */}
        <g ref={headRef} style={{ opacity: 0, pointerEvents: 'none' }}>
          {!completed && (
            <>
              <circle r={22} fill={color} opacity={0.18} />
              <circle r={11} fill={color} />
              <circle r={4} fill="var(--surface)" opacity={0.85} />
            </>
          )}
        </g>

        {/* blocked nudge */}
        {nudge && nudgePos && (
          <rect
            key={nudge.key}
            className="cell-nudge"
            x={nudgePos.x - CELL / 2 + 5}
            y={nudgePos.y - CELL / 2 + 5}
            width={CELL - 10}
            height={CELL - 10}
            rx={16}
            fill="none"
            stroke="var(--faint)"
            strokeWidth={3}
            onAnimationEnd={() => setNudge(null)}
          />
        )}

        {/* completion flourish: knot at the end + a tiny heart floating up (≤1.2s) */}
        <AnimatePresence>
          {completed && end && (
            <g transform={`translate(${end.x} ${end.y})`} style={{ pointerEvents: 'none' }}>
              <m.g initial={reduce ? false : { scale: 0.8 }} animate={{ scale: 1 }} transition={spring.pop}>
                <m.path
                  d={KNOT_PATH}
                  transform="translate(0 -2) scale(3.4)"
                  fill="var(--surface)"
                  stroke={color}
                  strokeWidth={0.9}
                  strokeLinejoin="round"
                  initial={reduce ? false : { pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.45, ease: 'easeOut', delay: 0.15 }}
                />
              </m.g>
              {!reduce && (
                <m.g
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: [0, 1, 0], y: -40 }}
                  transition={{ duration: 0.9, ease: 'easeOut', delay: 0.3 }}
                >
                  <path d={KNOT_PATH} transform="scale(1.6)" fill={color} />
                </m.g>
              )}
            </g>
          )}
        </AnimatePresence>
      </svg>
    </div>
  );
}
