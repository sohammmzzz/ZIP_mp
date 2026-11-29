'use client';

/**
 * The Zip board (SVG). Layers, bottom → top:
 *   cream tray · oat cells · visited-cell tints · walls · thread (the string) · checkpoints · head bead · effects
 *
 * The path is the string between the two cans: a soft cord in the player's colour with a twisted
 * fibre texture and a glint. On completion it tightens (a pulse runs along it) and a heart knot ties.
 *
 * Performance (PLAN §3.6):
 *  - Static layers are memoised and never re-render while drawing. React re-renders once per *step*.
 *  - The thread is written imperatively, never through React props. While a finger is down its head
 *    is drawn AT the finger (a rubber band along the legal axis, see ./thread.ts), synchronously in
 *    the pointer handler, so there is no tween or React render between finger and line. Keyboard,
 *    hints, taps and undo keep the eased segment tween (pathTiming).
 *  - The thread is split into a long *body* (rewritten once per step) and a short *tail* (the last
 *    one or two segments, rewritten per frame), so a frame only invalidates the paint of a few
 *    cells rather than the whole board. Translucent layers use group opacity so body + tail overlap
 *    without seams.
 *  - The board's drop shadow is a static box-shadow behind the SVG, not a CSS `filter` on it (a
 *    filter re-blurs the whole board on every repaint, which is a classic mobile jank source).
 */
import { AnimatePresence, m } from 'motion/react';
import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Puzzle } from '@/games/path/engine';
import { KNOT_PATH } from '@/components/brand/Can';
import { cx } from '@/components/ui/cx';
import { useCalm } from '@/components/providers/useCalm';
import { pathTiming } from '@/styles/motion';
import type { BlockReason, BoardController } from '../hooks/useBoardState';
import { usePathInput, type BoardGeometry } from '../hooks/usePathInput';
import { buildD, rubberHead, type Axis, type Pt } from './thread';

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

/** Oat cells sitting in the cream tray (one static path; never re-renders while drawing). */
const CellLayer = memo(function CellLayer({ size }: { size: number }) {
  const r = 18;
  const inset = 4;
  const w = CELL - inset * 2;
  let d = '';
  for (let i = 0; i < size * size; i++) {
    const x = (i % size) * CELL + inset;
    const y = Math.floor(i / size) * CELL + inset;
    d +=
      `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + w - r}Q${x + w} ${y + w} ${x + w - r} ${y + w}` +
      `H${x + r}Q${x} ${y + w} ${x} ${y + w - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`;
  }
  return <path d={d} fill="var(--bg)" stroke="var(--line)" strokeWidth={1} vectorEffect="non-scaling-stroke" />;
});

const WallLayer = memo(function WallLayer({ puzzle }: { puzzle: Puzzle }) {
  const size = puzzle.size;
  return (
    <g strokeLinecap="round">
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
        return (
          <g key={`${a}-${b}`}>
            {/* a soft shadow so the wall reads as a little raised fence */}
            <line x1={x1} y1={y1 + 3} x2={x2} y2={y2 + 3} stroke="var(--wall)" strokeOpacity={0.12} strokeWidth={15} />
            <line data-wall={`${a}-${b}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--wall)" strokeOpacity={0.86} strokeWidth={9} />
          </g>
        );
      })}
    </g>
  );
});

/** One tinted cell; memoised so a step only mounts the new rect instead of re-rendering all of them. */
const TintCell = memo(function TintCell({ c, size }: { c: number; size: number }) {
  const x = (c % size) * CELL;
  const y = Math.floor(c / size) * CELL;
  return <rect className="cell-tint" x={x + 5} y={y + 5} width={CELL - 10} height={CELL - 10} rx={16} />;
});

const TintLayer = memo(function TintLayer({ size, path, color }: { size: number; path: readonly number[]; color: string }) {
  return (
    <g fill={color}>
      {path.map((c) => (
        <TintCell key={c} c={c} size={size} />
      ))}
    </g>
  );
});

const Checkpoint = memo(function Checkpoint({
  x,
  y,
  n,
  reached,
  isNext,
  pulse,
  color,
  soft,
  ink,
  haloKey,
}: {
  x: number;
  y: number;
  n: number;
  reached: boolean;
  isNext: boolean;
  /** Slow wayfinding ring on the next target (only while the board takes input). */
  pulse: boolean;
  color: string;
  soft: string;
  ink: string;
  haloKey: number;
}) {
  const reduce = useCalm();
  return (
    <g transform={`translate(${x} ${y})`} className={cx('zip-cp', reached && 'is-reached')}>
      {isNext && pulse && !reduce && <circle className="zip-next-ring" r={30} fill="none" stroke={color} strokeWidth={5} />}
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
        animate={reached && !reduce ? { scale: [1, 1.16, 1] } : { scale: 1 }}
        transition={{ duration: 0.26, ease: 'easeOut' }}
      >
        {/* the button's lip: it presses in once reached */}
        <circle r={27} cy={4} fill="var(--wall)" opacity={reached ? 0.08 : 0.22} />
        <g className="zip-cp-body">
          <circle
            r={27}
            fill={reached ? soft : 'var(--ink)'}
            stroke={reached ? color : 'none'}
            strokeWidth={5}
            style={{ transition: 'fill 140ms var(--ease-standard)' }}
          />
          {!reached && (
            <path d="M-17 -12 A21 21 0 0 1 10 -20" stroke="var(--bg)" strokeOpacity={0.22} strokeWidth={4} strokeLinecap="round" fill="none" />
          )}
          <text
            textAnchor="middle"
            dominantBaseline="central"
            y={1}
            fontSize={n >= 10 ? 28 : 32}
            fontWeight={600}
            fill={reached ? ink : 'var(--bg)'}
            style={{ fontFamily: 'var(--font-display)', fontVariationSettings: '"SOFT" 100, "opsz" 36' }}
          >
            {n}
          </text>
        </g>
      </m.g>
    </g>
  );
});

/** Memoised: its props only change when a checkpoint is reached, not on every step. */
const CheckpointLayer = memo(function CheckpointLayer({
  puzzle,
  reached,
  color,
  soft,
  ink,
  pulse,
  haloKey,
}: {
  puzzle: Puzzle;
  reached: number;
  color: string;
  soft: string;
  ink: string;
  pulse: boolean;
  haloKey: number;
}) {
  return (
    <g>
      {puzzle.checkpoints.map((c, k) => {
        const p = center(puzzle.size, c);
        return (
          <Checkpoint
            key={c}
            x={p.x}
            y={p.y}
            n={k + 1}
            reached={k < reached}
            isNext={k === reached}
            pulse={pulse}
            color={color}
            soft={soft}
            ink={ink}
            haloKey={haloKey}
          />
        );
      })}
    </g>
  );
});

/* ───────────────────────────── thread (imperative) ───────────────────────────── */

const easeOut = (t: number) => 1 - (1 - t) * (1 - t) * (1 - t);
const lerp = (a: Pt, b: Pt, k: number): Pt => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });

/** Non-drag animations of the thread's last segment. `path` is the path they belong to. */
type ThreadAnim =
  | { kind: 'grow'; path: readonly number[]; t0: number; dur: number }
  | { kind: 'shrink'; path: readonly number[]; from: Pt; t0: number; dur: number }
  /** After a drag: the head springs back from the finger to the end cell's centre. */
  | { kind: 'settle'; path: readonly number[]; from: Pt; retract: boolean; t0: number; dur: number };

type Layer = 'halo' | 'main' | 'fibre' | 'sheen';
const LAYERS: readonly Layer[] = ['halo', 'main', 'fibre', 'sheen'];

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
  const soft = who === 'you' ? 'var(--you-soft)' : 'var(--them-soft)';
  const ink = who === 'you' ? 'var(--you-ink)' : 'var(--them-ink)';
  const path = useMemo<readonly number[]>(() => controller?.path ?? pathProp ?? EMPTY, [controller?.path, pathProp]);
  const reached = useMemo(() => {
    if (controller) return controller.reached;
    const set = new Set(puzzle.checkpoints);
    return path.filter((c) => set.has(c)).length;
  }, [controller, path, puzzle.checkpoints]);
  const completed = celebrate ?? controller?.completed ?? false;
  const reduce = useCalm();
  const uid = useId().replace(/:/g, '');
  const gradId = `thread-${uid}`;
  const fibreId = `fibre-${uid}`;

  const svgRef = useRef<SVGSVGElement>(null);
  /** [body, tail] path elements per layer. */
  const els = useRef<Record<Layer, [SVGPathElement | null, SVGPathElement | null]>>({
    halo: [null, null],
    main: [null, null],
    fibre: [null, null],
    sheen: [null, null],
  });
  const zingRef = useRef<SVGPathElement>(null);
  const headRef = useRef<SVGGElement>(null);
  const gradRef = useRef<SVGLinearGradientElement>(null);
  const raf = useRef<number>(0);

  /* ── thread state (refs only: none of this re-renders React) ── */
  const ctlRef = useRef(controller);
  const calmRef = useRef(reduce);
  const pathRef = useRef<readonly number[]>(path);
  /** Last path prop the layout effect handled (for grow / shrink detection). */
  const prevPath = useRef<readonly number[]>([]);
  /** Last path the painter actually drew (a drag paints steps before React renders them). */
  const painted = useRef<readonly number[] | null>(null);
  /** Finger in viewBox units while dragging. */
  const follow = useRef<Pt | null>(null);
  const axis = useRef<Axis | null>(null);
  const anim = useRef<ThreadAnim | null>(null);
  /** What the last frame drew, to skip redundant DOM writes. */
  const drawn = useRef({ bodyPath: null as readonly number[] | null, bodyLen: -1, size: 0, zingPath: null as readonly number[] | null, tail: '', head: '', grad: '' });
  const lastTail = useRef<{ head: Pt; retract: boolean } | null>(null);
  const centres = useRef<{ path: readonly number[] | null; size: number; pts: Pt[] }>({ path: null, size: 0, pts: [] });

  const ptsOf = useCallback((p: readonly number[]) => {
    const c = centres.current;
    if (c.path !== p || c.size !== size) {
      c.path = p;
      c.size = size;
      c.pts = p.map((i) => center(size, i));
    }
    return c.pts;
  }, [size]);

  /** Draw one frame. Returns true while an animation still needs frames. */
  const paint = useCallback(
    (now: number): boolean => {
      const ctl = ctlRef.current;
      const a = anim.current;
      const dragging = !!follow.current && !!ctl;
      const path = dragging ? ctl!.getPath() : a?.kind === 'settle' ? a.path : pathRef.current;
      painted.current = path;
      const n = path.length;
      const pts = ptsOf(path);
      const w = drawn.current;
      let bodyLen = n;
      let tail: Pt[] | null = null;
      let head: Pt | null = n ? pts[n - 1] : null;
      let more = false;
      lastTail.current = null;

      if (n > 0 && dragging) {
        // `check(-1)` answers 'locked' before anything else when the board is locked or solved
        // (the snapshot's `locked` can be one render stale right after the final step).
        const probe = ctl!.check(-1);
        const live = probe.ok || probe.reason !== 'locked';
        if (live) {
          const r = rubberHead({
            size,
            cell: CELL,
            path,
            pointer: follow.current!,
            axis: axis.current,
            canExtend: (c) => ctl!.check(c).ok,
            canRetract: true,
          });
          axis.current = r.axis;
          const E = pts[n - 1];
          head = r.head;
          if (r.mode === 'retract') {
            bodyLen = n - 1;
            tail = [pts[n - 2], head];
          } else if (head.x !== E.x || head.y !== E.y) tail = [E, head];
          if (tail) lastTail.current = { head, retract: r.mode === 'retract' };
        }
      } else if (n > 0 && a && a.path === path) {
        const t = Math.min(1, (now - a.t0) / a.dur);
        const k = easeOut(t);
        const E = pts[n - 1];
        if (t < 1) {
          more = true;
          if (a.kind === 'grow' && n >= 2) {
            bodyLen = n - 1;
            head = lerp(pts[n - 2], E, k);
            tail = [pts[n - 2], head];
          } else if (a.kind === 'shrink') {
            head = lerp(a.from, E, k);
            tail = [E, head];
          } else if (a.kind === 'settle') {
            head = lerp(a.from, E, k);
            if (a.retract && n >= 2) {
              bodyLen = n - 1;
              tail = [pts[n - 2], head];
            } else tail = [E, head];
          }
        } else anim.current = null;
      } else if (a) anim.current = null;

      // Body: only rewritten when the step / mode changes (one big invalidation per step, not per frame).
      if (w.bodyPath !== path || w.bodyLen !== bodyLen || w.size !== size) {
        const bodyPts = bodyLen >= 2 ? pts.slice(0, bodyLen) : tail ? [] : pts.slice(0, bodyLen);
        const d = buildD(bodyPts);
        for (const l of LAYERS) els.current[l][0]?.setAttribute('d', d);
        w.bodyPath = path;
        w.bodyLen = bodyLen;
        w.size = size;
      }
      if (w.zingPath !== path || w.size !== size) {
        zingRef.current?.setAttribute('d', buildD(pts));
        w.zingPath = path;
      }
      // Tail: the last one or two segments, rewritten per frame (small paint invalidation).
      const td = tail ? buildD(tail) : '';
      if (td !== w.tail) {
        for (const l of LAYERS) els.current[l][1]?.setAttribute('d', td);
        w.tail = td;
      }
      // Gradient runs from the first cell to the body/tail joint, so the joint is fully opaque and
      // the two overlapping round caps don't show a seam. Beyond the joint the gradient pads (opaque).
      const g = gradRef.current;
      if (g && n > 0) {
        const first = pts[0];
        const joint = pts[Math.max(0, bodyLen - 1)];
        const gk = `${first.x},${first.y},${joint.x},${joint.y}`;
        if (gk !== w.grad) {
          g.setAttribute('x1', String(first.x));
          g.setAttribute('y1', String(first.y));
          // keep a non-zero vector so the gradient renders for a single dot
          g.setAttribute('x2', String(joint.x + (joint.x === first.x && joint.y === first.y ? 1 : 0)));
          g.setAttribute('y2', String(joint.y));
          w.grad = gk;
        }
      }
      const hEl = headRef.current;
      if (hEl) {
        const hk = head ? `translate(${head.x} ${head.y})` : '';
        if (hk !== w.head) {
          if (head) {
            hEl.setAttribute('transform', hk);
            hEl.style.opacity = '1';
          } else hEl.style.opacity = '0';
          w.head = hk;
        }
      }
      return more;
    },
    [ptsOf, size],
  );

  const run = useCallback(() => {
    cancelAnimationFrame(raf.current);
    if (!paint(performance.now())) return;
    const tick = (now: number) => {
      if (paint(now)) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }, [paint]);

  /** Fed by usePathInput, synchronously inside the pointer handler: no React render in between. */
  const onPointer = useCallback(
    (pt: Pt | null) => {
      if (pt) {
        follow.current = pt;
        anim.current = null;
        run();
        return;
      }
      if (!follow.current) return;
      const last = lastTail.current;
      const from = painted.current;
      follow.current = null;
      axis.current = null;
      if (last && from && !calmRef.current) {
        anim.current = { kind: 'settle', path: from, from: last.head, retract: last.retract, t0: performance.now(), dur: pathTiming.settleMs };
      }
      run();
    },
    [run],
  );

  useLayoutEffect(() => {
    ctlRef.current = controller;
    calmRef.current = reduce;
  });

  useLayoutEffect(() => {
    const prev = prevPath.current;
    const next = path;
    prevPath.current = next;
    pathRef.current = next;
    // A drag already painted this path before React rendered it (and maybe started its settle):
    // never replay a tween for it, just keep going.
    if (next === painted.current && centres.current.size === size) {
      run();
      return;
    }
    anim.current = null;
    const grew = next.length === prev.length + 1 && prev.every((c, i) => next[i] === c);
    const shrank = next.length === prev.length - 1 && next.every((c, i) => prev[i] === c);
    if (!follow.current && !reduce && next.length >= 1 && !(grew && next.length === 1)) {
      const t0 = performance.now();
      if (grew) anim.current = { kind: 'grow', path: next, t0, dur: pathTiming.segmentMs };
      else if (shrank) anim.current = { kind: 'shrink', path: next, from: center(size, prev[prev.length - 1]), t0, dur: pathTiming.backtrackMs };
    }
    run();
  }, [path, size, reduce, run]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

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
    onPointer,
  });
  // Stable ref callbacks (a fresh closure per render would detach/re-attach every path on every step).
  const refs = useMemo(() => {
    const r = {} as Record<Layer, [(el: SVGPathElement | null) => void, (el: SVGPathElement | null) => void]>;
    for (const l of LAYERS) r[l] = [(el) => void (els.current[l][0] = el), (el) => void (els.current[l][1] = el)];
    return r;
  }, []);
  const threadRef = (l: Layer, i: 0 | 1) => refs[l][i];
  const total = S + PAD * 2;

  const interactive = !!controller && !disabled && !completed;
  const end = path.length ? center(size, path[path.length - 1]) : null;
  const nudgePos = nudge ? center(size, nudge.cell) : null;

  return (
    <div className={cx('relative w-full', className)}>
      {/* the tray's soft lift: a static box-shadow behind the svg (cheap), sized to the tray rect */}
      <div
        aria-hidden
        className={cx('zip-board-shadow', faded && 'is-faded')}
        style={{
          inset: `${((PAD / 2) / total) * 100}%`,
          borderRadius: `${(28 / (S + PAD)) * 100}%`,
        }}
      />
      <svg
        ref={svgRef}
        viewBox={`${-PAD} ${-PAD} ${total} ${total}`}
        className={cx(
          'board-surface zip-board relative block aspect-square w-full outline-none transition-[opacity,filter] duration-300',
          interactive ? 'cursor-pointer' : 'cursor-default',
          faded && 'is-faded opacity-55 saturate-50',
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
            <stop offset="0" stopColor={color} stopOpacity={0.7} />
            <stop offset="1" stopColor={color} stopOpacity={1} />
          </linearGradient>
          {/* twisted-cord fibres: diagonal strands in user space read as a twist on both axes */}
          <pattern id={fibreId} width={14} height={14} patternUnits="userSpaceOnUse" patternTransform="rotate(38)">
            <rect width={4.5} height={14} fill="var(--surface)" />
          </pattern>
        </defs>

        <rect
          x={-PAD / 2}
          y={-PAD / 2}
          width={S + PAD}
          height={S + PAD}
          rx={28}
          fill="var(--surface)"
          stroke="var(--line)"
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
        <CellLayer size={size} />
        <g style={{ opacity: completed ? 0.2 : 0.13, transition: 'opacity 600ms var(--ease-standard)' }}>
          <TintLayer size={size} path={path} color={color} />
        </g>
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
          {/* each layer = body (long, per step) + tail (short, per frame); translucency is on the
              group so the overlapping caps where they meet don't double up */}
          <g opacity={0.14} stroke={color} strokeWidth={48}>
            <path ref={threadRef('halo', 0)} />
            <path ref={threadRef('halo', 1)} />
          </g>
          <g className={cx('zip-thread-main', completed && !reduce && 'thread-tighten')} stroke={`url(#${gradId})`} strokeWidth={28}>
            <path ref={threadRef('main', 0)} />
            <path ref={threadRef('main', 1)} />
          </g>
          <g opacity={0.3} stroke={`url(#${fibreId})`} strokeWidth={22}>
            <path ref={threadRef('fibre', 0)} />
            <path ref={threadRef('fibre', 1)} />
          </g>
          {/* glint along the upper edge of the cord */}
          <g opacity={0.42} stroke="var(--surface)" strokeWidth={4} transform="translate(-3 -6)">
            <path ref={threadRef('sheen', 0)} />
            <path ref={threadRef('sheen', 1)} />
          </g>
          {/* completion: a pulse runs along the string as it pulls taut */}
          <path
            ref={zingRef}
            className={cx('zip-zing', completed && !reduce && 'is-on')}
            pathLength={1}
            stroke="var(--surface)"
            strokeWidth={12}
            strokeDasharray="0.16 1"
          />
        </g>

        <CheckpointLayer puzzle={puzzle} reached={reached} color={color} soft={soft} ink={ink} pulse={interactive} haloKey={haloKey} />

        {/* head bead */}
        <g ref={headRef} style={{ opacity: 0, pointerEvents: 'none' }}>
          {!completed && (
            <>
              <circle r={24} fill={color} opacity={0.16} />
              <circle r={14} fill={color} stroke="var(--surface)" strokeWidth={4} />
              <circle r={4} cx={-3} cy={-3} fill="var(--surface)" opacity={0.8} />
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

        {/* completion flourish (≤ 1.2s): the string pulls taut, then a heart knot ties at the end */}
        <AnimatePresence>
          {completed && end && (
            <g transform={`translate(${end.x} ${end.y})`} style={{ pointerEvents: 'none' }}>
              <m.g
                initial={reduce ? false : { scale: 0.55, rotate: -14 }}
                animate={reduce ? { scale: 1, rotate: 0 } : { scale: [0.55, 1.14, 1], rotate: 0 }}
                transition={{ duration: 0.55, ease: [0.32, 0.72, 0, 1], delay: 0.35 }}
              >
                {/* the bow's loose ends */}
                <m.path
                  d="M-4 10 Q-14 22 -22 24 M4 10 Q14 22 22 24"
                  fill="none"
                  stroke={color}
                  strokeWidth={6}
                  strokeLinecap="round"
                  initial={reduce ? false : { pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.3, ease: 'easeOut', delay: 0.6 }}
                />
                <m.path
                  d={KNOT_PATH}
                  transform="translate(0 -1) scale(3.6)"
                  fill={color}
                  initial={reduce ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.25, ease: 'easeOut', delay: 0.62 }}
                />
                <m.path
                  d={KNOT_PATH}
                  transform="translate(0 -1) scale(3.6)"
                  fill="none"
                  stroke="var(--surface)"
                  strokeWidth={0.8}
                  strokeLinejoin="round"
                  initial={reduce ? false : { pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.42, ease: 'easeOut', delay: 0.35 }}
                />
              </m.g>
              {!reduce && (
                <m.g
                  initial={{ opacity: 0, y: -14 }}
                  animate={{ opacity: [0, 1, 0], y: -46 }}
                  transition={{ duration: 0.7, ease: 'easeOut', delay: 0.5 }}
                >
                  <path d={KNOT_PATH} transform="scale(1.5)" fill={color} />
                </m.g>
              )}
            </g>
          )}
        </AnimatePresence>
      </svg>
    </div>
  );
}
