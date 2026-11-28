'use client';
/**
 * Tin-can characters (DESIGN.md §4).
 *
 *  <CanBuddy who size mood interactive look lookAt facing label emoji onBoop className />
 *  <CanPair width size moodYou moodThem tension themStatus interactive look knot label onBoop className />
 *
 * Each instance runs at most one rAF (paused offscreen / while hidden, none under reduced motion).
 * All per-frame work is attribute writes from `CanRig`; React only renders on prop changes.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { haptic } from '@/lib/haptics';
import { CanArt, KNOT_PATH, canDims, useSvgId, type CanFacing } from './Can';
import { CanRig, moodLayers, armRest, toSvgPoint, useFrameLoop, usePointerLook, useStill, type CanMood } from './rig';

export type { CanMood } from './rig';
export { CanRig } from './rig';

const n2 = (v: number) => Math.round(v * 100) / 100;

/* ───────────────────────── figure (shared by buddy, pair and launch) ───────────────────────── */

export interface CanFigureProps {
  rig: CanRig;
  who: 'you' | 'them';
  arms?: boolean;
  emoji?: string;
}

/** The SVG <g> of one animated can. Driven entirely by `rig` (attribute writes). */
export function CanFigure({ rig, who, arms = true, emoji }: CanFigureProps) {
  const gid = useSvgId('cb');
  // Initial layer opacities only; afterwards the rig owns these attributes.
  const [init] = useState(() => moodLayers(rig.mood));
  const [rest] = useState(armRest);
  const attach = useCallback((el: SVGGElement | null) => rig.attach(el), [rig]);
  const d = rig.d;
  const { cx, w, faceX, eyeY, eyeDx, eyeR, mouthY, top, x0, x1, shoulderY, sign } = d;
  const side = sign || 1;
  const tone = who === 'you' ? 'var(--you)' : 'var(--them)';
  const stroke = Math.max(1.2, w * 0.055);
  const lw = w * 0.04;
  const armLen = w * 0.3;
  const sl = x0 + w * 0.07;
  const sr = x1 - w * 0.07;
  const eye = (k: -1 | 1) => faceX + k * eyeDx;
  const ink = 'var(--can-eye)';
  return (
    <g ref={attach}>
      <ellipse data-p="shadow" cx={n2(cx)} cy={n2(d.bottom + d.ry * 0.35)} rx={n2(d.r * 1.05)} ry={n2(d.ry * 0.75)} fill="var(--can-lo)" opacity={0.16} />
      <g data-p="body">
        {arms && (
          <>
            <g data-p="armL" transform={`rotate(${rest[0]} ${n2(sl)} ${n2(shoulderY)})`}>
              <path d={`M${n2(sl)} ${n2(shoulderY)} v${n2(armLen)}`} stroke="var(--ink)" strokeWidth={n2(w * 0.13)} strokeLinecap="round" />
              <path d={`M${n2(sl)} ${n2(shoulderY)} v${n2(armLen)}`} stroke="var(--tin)" strokeWidth={n2(w * 0.13 - stroke * 1.5)} strokeLinecap="round" />
            </g>
            <g data-p="armR" transform={`rotate(${rest[1]} ${n2(sr)} ${n2(shoulderY)})`}>
              <path d={`M${n2(sr)} ${n2(shoulderY)} v${n2(armLen)}`} stroke="var(--ink)" strokeWidth={n2(w * 0.13)} strokeLinecap="round" />
              <path d={`M${n2(sr)} ${n2(shoulderY)} v${n2(armLen)}`} stroke="var(--tin)" strokeWidth={n2(w * 0.13 - stroke * 1.5)} strokeLinecap="round" />
            </g>
          </>
        )}
        <CanArt d={d} tone={tone} gradId={gid} stroke={stroke} />
        {emoji && (
          <g transform={`translate(${n2(cx - side * w * 0.14)} ${n2((d.bandTop + d.bandBot) / 2 + d.ry * 0.5)})`}>
            <circle r={n2(w * 0.13)} fill="var(--surface)" stroke="var(--ink)" strokeWidth={n2(stroke * 0.6)} />
            <text textAnchor="middle" dominantBaseline="central" y={n2(w * 0.01)} fontSize={n2(w * 0.15)} aria-hidden>
              {emoji}
            </text>
          </g>
        )}
        <g data-p="face">
          <g data-p="cheeks" opacity={init.cheeks}>
            <ellipse cx={n2(faceX - eyeDx - w * 0.1)} cy={n2(eyeY + w * 0.1)} rx={n2(w * 0.08)} ry={n2(w * 0.046)} fill={tone} />
            <ellipse cx={n2(faceX + eyeDx + w * 0.1)} cy={n2(eyeY + w * 0.1)} rx={n2(w * 0.08)} ry={n2(w * 0.046)} fill={tone} />
          </g>
          <g data-p="eyes">
            <g data-p="eyeOpen" opacity={init.eyeOpen}>
              {([-1, 1] as const).map((k) => (
                <g key={k} data-p={k < 0 ? 'eyeL' : 'eyeR'}>
                  <circle cx={n2(eye(k))} cy={n2(eyeY)} r={n2(eyeR)} fill={ink} />
                  <circle cx={n2(eye(k) - eyeR * 0.32)} cy={n2(eyeY - eyeR * 0.36)} r={n2(eyeR * 0.38)} fill="var(--can-hi)" />
                  <circle cx={n2(eye(k) + eyeR * 0.4)} cy={n2(eyeY + eyeR * 0.38)} r={n2(eyeR * 0.15)} fill="var(--can-hi)" opacity={0.8} />
                </g>
              ))}
            </g>
            <g data-p="eyeJoy" opacity={init.eyeJoy} fill="none" stroke={ink} strokeWidth={n2(lw * 1.15)} strokeLinecap="round">
              {([-1, 1] as const).map((k) => (
                <path key={k} d={`M${n2(eye(k) - eyeR * 1.15)} ${n2(eyeY + eyeR * 0.5)} Q${n2(eye(k))} ${n2(eyeY - eyeR * 1.4)} ${n2(eye(k) + eyeR * 1.15)} ${n2(eyeY + eyeR * 0.5)}`} />
              ))}
            </g>
            <g data-p="eyeClosed" opacity={init.eyeClosed} fill="none" stroke={ink} strokeWidth={n2(lw)} strokeLinecap="round">
              {([-1, 1] as const).map((k) => (
                <path key={k} d={`M${n2(eye(k) - eyeR * 1.15)} ${n2(eyeY)} Q${n2(eye(k))} ${n2(eyeY + eyeR * 1.2)} ${n2(eye(k) + eyeR * 1.15)} ${n2(eyeY)}`} />
              ))}
            </g>
          </g>
          <g data-p="brows" opacity={init.brows} fill="none" stroke={ink} strokeWidth={n2(lw * 0.9)} strokeLinecap="round">
            <path d={`M${n2(eye(-1) - eyeR * 1.3)} ${n2(eyeY - eyeR * 1.7)} L${n2(eye(-1) + eyeR * 1.0)} ${n2(eyeY - eyeR * 2.5)}`} />
            <path d={`M${n2(eye(1) + eyeR * 1.3)} ${n2(eyeY - eyeR * 1.7)} L${n2(eye(1) - eyeR * 1.0)} ${n2(eyeY - eyeR * 2.5)}`} />
          </g>
          <path
            data-p="mSmile"
            opacity={init.mSmile}
            d={`M${n2(faceX - w * 0.065)} ${n2(mouthY)} Q${n2(faceX)} ${n2(mouthY + w * 0.07)} ${n2(faceX + w * 0.065)} ${n2(mouthY)}`}
            fill="none"
            stroke={ink}
            strokeWidth={n2(lw)}
            strokeLinecap="round"
          />
          <g data-p="mGrin" opacity={init.mGrin}>
            <path
              d={`M${n2(faceX - w * 0.085)} ${n2(mouthY - w * 0.01)} Q${n2(faceX)} ${n2(mouthY + w * 0.15)} ${n2(faceX + w * 0.085)} ${n2(mouthY - w * 0.01)} Z`}
              fill={ink}
              stroke={ink}
              strokeWidth={n2(lw * 0.6)}
              strokeLinejoin="round"
            />
            <ellipse cx={n2(faceX + w * 0.01)} cy={n2(mouthY + w * 0.045)} rx={n2(w * 0.035)} ry={n2(w * 0.018)} fill="var(--you)" />
          </g>
          <ellipse data-p="mO" opacity={init.mO} cx={n2(faceX)} cy={n2(mouthY + w * 0.02)} rx={n2(w * 0.028)} ry={n2(w * 0.034)} fill={ink} />
          <path
            data-p="mFrown"
            opacity={init.mFrown}
            d={`M${n2(faceX - w * 0.06)} ${n2(mouthY + w * 0.045)} Q${n2(faceX)} ${n2(mouthY - w * 0.015)} ${n2(faceX + w * 0.06)} ${n2(mouthY + w * 0.045)}`}
            fill="none"
            stroke={ink}
            strokeWidth={n2(lw)}
            strokeLinecap="round"
          />
          <path
            data-p="mFlat"
            opacity={init.mFlat}
            d={`M${n2(faceX - w * 0.045)} ${n2(mouthY + w * 0.02)} L${n2(faceX + w * 0.045)} ${n2(mouthY + w * 0.005)}`}
            fill="none"
            stroke={ink}
            strokeWidth={n2(lw)}
            strokeLinecap="round"
          />
        </g>
      </g>
      <g data-p="zz" opacity={init.zz}>
        <g data-p="zzFloat">
          <text
            x={n2(cx - side * w * 0.32)}
            y={n2(top - w * 0.04)}
            fontSize={n2(w * 0.22)}
            fill="var(--muted)"
            textAnchor="middle"
            style={{ fontFamily: 'var(--font-display)', fontStyle: 'italic' }}
          >
            z
          </text>
          <text
            x={n2(cx - side * w * 0.52)}
            y={n2(top - w * 0.24)}
            fontSize={n2(w * 0.15)}
            fill="var(--muted)"
            textAnchor="middle"
            style={{ fontFamily: 'var(--font-display)', fontStyle: 'italic' }}
          >
            z
          </text>
        </g>
      </g>
      <g data-p="heart" opacity={init.heart}>
        <g data-p="heartFloat">
          <path
            d={KNOT_PATH}
            transform={`translate(${n2(cx + side * w * 0.34)} ${n2(top - w * 0.14)}) scale(${n2(w * 0.032)})`}
            fill="var(--you)"
            stroke="var(--ink)"
            strokeWidth={n2(0.9 / (w * 0.032))}
            strokeLinejoin="round"
          />
        </g>
      </g>
    </g>
  );
}

/* ───────────────────────── CanBuddy ───────────────────────── */

export interface CanBuddyProps {
  who?: 'you' | 'them';
  /** Rendered height in px. */
  size?: number;
  mood?: CanMood;
  /** Tap/press to boop: squash-and-stretch + haptic. Default true. */
  interactive?: boolean;
  /** Eyes follow the finger/pointer. Default true. */
  look?: boolean;
  /** Gaze at this viewport (client) point instead of the pointer, e.g. a focused input. */
  lookAt?: { x: number; y: number } | null;
  /** Which way the can faces (string side). Default: you → right, them → left. */
  facing?: 'left' | 'right';
  /** Little stubby arms. Default true. */
  arms?: boolean;
  /** An emoji pinned on the label band. */
  emoji?: string;
  className?: string;
  label?: string;
  onBoop?: () => void;
}

// local geometry: viewBox 0 0 64 84
const B_VW = 64;
const B_VH = 84;

export function CanBuddy({
  who = 'you',
  size = 64,
  mood = 'idle',
  interactive = true,
  look = true,
  lookAt,
  facing,
  arms = true,
  emoji,
  className,
  label,
  onBoop,
}: CanBuddyProps) {
  const face: CanFacing = facing ?? (who === 'you' ? 'right' : 'left');
  const still = useStill();
  const rig = useMemo(() => new CanRig(canDims(32, 24, 36, 46, face), 'idle'), [face]);
  const rigs = useMemo(() => [rig] as const, [rig]);
  const svgRef = useRef<SVGSVGElement>(null);
  const stillTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    rig.setMood(mood);
    if (still) rig.renderStill();
  }, [rig, mood, still]);

  const lx = lookAt?.x;
  const ly = lookAt?.y;
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || lx === undefined || ly === undefined) return;
    rig.lookAt(toSvgPoint(svg, lx, ly));
    if (still) rig.renderStill();
    return () => rig.lookAt(null);
  }, [rig, lx, ly, still]);

  const pointerLook = look && lx === undefined;
  usePointerLook(svgRef, pointerLook, rigs, still ? () => rig.renderStill() : undefined);
  useFrameLoop(svgRef, !still, (t, dt) => rig.update(t, dt));
  useEffect(() => () => clearTimeout(stillTimer.current), []);

  const boop = () => {
    haptic('press');
    if (still) {
      rig.setStillBoop(true);
      rig.renderStill();
      clearTimeout(stillTimer.current);
      stillTimer.current = setTimeout(() => {
        rig.setStillBoop(false);
        rig.renderStill();
      }, 650);
    } else rig.boop();
    onBoop?.();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      boop();
    }
  };

  return (
    <svg
      ref={svgRef}
      width={n2((size * B_VW) / B_VH)}
      height={size}
      viewBox={`0 0 ${B_VW} ${B_VH}`}
      className={['can-buddy', className].filter(Boolean).join(' ')}
      fill="none"
      role={interactive ? 'button' : label ? 'img' : undefined}
      aria-label={label ?? (interactive ? (who === 'you' ? 'your can' : 'their can') : undefined)}
      aria-hidden={!interactive && !label ? true : undefined}
      tabIndex={interactive ? 0 : undefined}
      onPointerDown={interactive ? boop : undefined}
      onKeyDown={interactive ? onKey : undefined}
      data-interactive={interactive ? '' : undefined}
    >
      <CanFigure rig={rig} who={who} arms={arms} emoji={emoji} />
    </svg>
  );
}

/* ───────────────────────── CanPair ───────────────────────── */

export interface CanPairProps {
  /** Can height in px (alternative to width). */
  size?: number;
  /** Rendered width in px (height follows the 260×124 aspect). */
  width?: number;
  moodYou?: CanMood;
  moodThem?: CanMood;
  /** 0..1 how taut the string is (1 = straight). */
  tension?: number;
  /** Partner presence: offline → the sage can dozes (and dims a touch); playing → it concentrates. */
  themStatus?: 'online' | 'offline' | 'playing';
  /** Tap a can to boop it; drag the string to pluck it. Default true. */
  interactive?: boolean;
  /** Eyes follow the pointer. Default true. */
  look?: boolean;
  /** Heart knot in the middle of the string (animates in when it turns on). Default true. */
  knot?: boolean;
  label?: string;
  onBoop?: (who: 'you' | 'them') => void;
  className?: string;
}

const P_VW = 260;
const P_VH = 124;
const P_CAN_W = 40;
const P_CAN_H = 52;
const P_TOP = 48;

function restSag(dist: number, tension: number) {
  const k = Math.max(0, Math.min(1, tension));
  return Math.pow(1 - k, 1.3) * dist * 0.2 + 1.5;
}

function stringPath(a: { x: number; y: number }, b: { x: number; y: number }, ox: number, oy: number) {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const c = { x: mx + 2 * ox, y: my + 2 * oy };
  return { d: `M${n2(a.x)} ${n2(a.y)} Q${n2(c.x)} ${n2(c.y)} ${n2(b.x)} ${n2(b.y)}`, mid: { x: mx + ox, y: my + oy }, ang: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI };
}

export function CanPair({
  size,
  width,
  moodYou = 'idle',
  moodThem = 'idle',
  tension = 0.4,
  themStatus = 'online',
  interactive = true,
  look = true,
  knot = true,
  label,
  onBoop,
  className,
}: CanPairProps) {
  const w = width ?? (size ? (size * P_VW) / P_CAN_H : 220);
  const still = useStill();
  const rigs = useMemo(
    () => [new CanRig(canDims(46, P_TOP, P_CAN_W, P_CAN_H, 'right'), moodYou), new CanRig(canDims(214, P_TOP, P_CAN_W, P_CAN_H, 'left'), moodThem)] as const,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rigs are created once; moods flow in via effects
    [],
  );
  const [you, them] = rigs;
  const svgRef = useRef<SVGSVGElement>(null);
  const strRef = useRef<SVGPathElement>(null);
  const hitRef = useRef<SVGPathElement>(null);
  const knotRef = useRef<SVGGElement>(null);
  const sim = useRef({ ox: 0, oy: 0, vx: 0, vy: 0, drag: null as { x: number; y: number } | null, lastOx: 0, lastOy: 0, kn: knot ? 1 : 0, knV: 0 });
  const props = useRef({ tension, knot });
  useEffect(() => {
    props.current = { tension, knot };
  }, [tension, knot]);

  const [initial] = useState(() => {
    const a = you.d.hole;
    const b = them.d.hole;
    return stringPath(a, b, 0, restSag(Math.hypot(b.x - a.x, b.y - a.y), tension));
  });

  const themMood: CanMood = themStatus === 'offline' ? 'sleepy' : themStatus === 'playing' && moodThem === 'idle' ? 'thinking' : moodThem;

  const writeString = useCallback(
    (ox: number, oy: number, kn: number) => {
      const s = stringPath(you.holePoint(), them.holePoint(), ox, oy);
      strRef.current?.setAttribute('d', s.d);
      hitRef.current?.setAttribute('d', s.d);
      knotRef.current?.setAttribute('transform', `translate(${n2(s.mid.x)} ${n2(s.mid.y)}) rotate(${n2(s.ang)}) scale(${n2(Math.max(0, kn) * 1.05)})`);
      knotRef.current?.setAttribute('opacity', String(n2(Math.min(1, Math.max(0, kn)))));
    },
    [you, them],
  );

  useEffect(() => {
    you.setMood(moodYou);
    them.setMood(themMood);
    them.place(0, 0, 0, themStatus === 'offline' ? 0.82 : 1);
    if (still) {
      you.renderStill();
      them.renderStill();
      const a = you.holePoint();
      const b = them.holePoint();
      writeString(0, restSag(Math.hypot(b.x - a.x, b.y - a.y), tension), knot ? 1 : 0);
    }
  }, [you, them, moodYou, themMood, themStatus, still, tension, knot, writeString]);

  usePointerLook(svgRef, look && !still, rigs, still ? () => rigs.forEach((r) => r.renderStill()) : undefined);

  useFrameLoop(svgRef, !still, (t, dt) => {
    you.update(t, dt);
    them.update(t, dt);
    const a = you.holePoint();
    const b = them.holePoint();
    const s = sim.current;
    const { tension: ten, knot: kOn } = props.current;
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const slack = 1 - Math.max(0, Math.min(1, ten)) * 0.6;
    const TAU = Math.PI * 2;
    const tx = 2 * Math.sin((t * TAU) / 6.5) * slack;
    const ty = restSag(dist, ten) + 1.4 * Math.sin((t * TAU) / 4.9 + 1) * slack;
    if (s.drag) {
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      let dx = s.drag.x - mx;
      let dy = s.drag.y - my;
      const len = Math.hypot(dx, dy);
      const max = 34;
      if (len > max) {
        dx = (dx / len) * max;
        dy = (dy / len) * max;
      }
      s.vx = (dx - s.ox) / Math.max(dt, 1 / 120);
      s.vy = (dy - s.oy) / Math.max(dt, 1 / 120);
      s.ox = dx;
      s.oy = dy;
    } else {
      const k = 150 + 200 * ten;
      const c = 7;
      s.vx += (-k * (s.ox - tx) - c * s.vx) * dt;
      s.vy += (-k * (s.oy - ty) - c * s.vy) * dt;
      s.ox += s.vx * dt;
      s.oy += s.vy * dt;
    }
    const kt = kOn ? 1 : 0;
    s.knV += (-260 * (s.kn - kt) - 16 * s.knV) * dt;
    s.kn += s.knV * dt;
    writeString(s.ox, s.oy, s.kn);
  });

  const boop = (who: 'you' | 'them') => (e: RPointerEvent) => {
    e.stopPropagation();
    haptic('press');
    const r = who === 'you' ? you : them;
    if (still) {
      r.setStillBoop(true);
      r.renderStill();
      setTimeout(() => {
        r.setStillBoop(false);
        r.renderStill();
      }, 650);
    } else {
      r.boop();
      sim.current.vy += 70;
      sim.current.vx += who === 'you' ? 30 : -30;
    }
    onBoop?.(who);
  };
  const keyBoop = (who: 'you' | 'them') => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      boop(who)({ stopPropagation() {} } as RPointerEvent);
    }
  };

  const pluckStart = (e: RPointerEvent<SVGPathElement>) => {
    if (still || !svgRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    sim.current.drag = toSvgPoint(svgRef.current, e.clientX, e.clientY);
    haptic('tick');
  };
  const pluckMove = (e: RPointerEvent<SVGPathElement>) => {
    if (!sim.current.drag || !svgRef.current) return;
    sim.current.drag = toSvgPoint(svgRef.current, e.clientX, e.clientY);
  };
  const pluckEnd = () => {
    if (!sim.current.drag) return;
    sim.current.drag = null;
    haptic('tick');
  };

  const hit = (r: CanRig) => ({ x: r.d.cx - r.d.w * 0.75, y: r.d.top - 10, width: r.d.w * 1.5, height: r.d.h + 18 });

  return (
    <svg
      ref={svgRef}
      width={n2(w)}
      height={n2((w * P_VH) / P_VW)}
      viewBox={`0 0 ${P_VW} ${P_VH}`}
      className={['can-pair', className].filter(Boolean).join(' ')}
      fill="none"
      role="group"
      aria-label={label ?? 'two tin cans on a string'}
    >
      <CanFigure rig={you} who="you" />
      <CanFigure rig={them} who="them" />
      <path ref={strRef} d={initial.d} stroke="var(--latte)" strokeWidth={2.2} strokeLinecap="round" />
      <g ref={knotRef} transform={`translate(${n2(initial.mid.x)} ${n2(initial.mid.y)}) scale(${knot ? 1.05 : 0})`} opacity={knot ? 1 : 0}>
        <path d={KNOT_PATH} fill="var(--bg)" stroke="var(--you)" strokeWidth={2} strokeLinejoin="round" />
      </g>
      {interactive && (
        <>
          <path
            ref={hitRef}
            d={initial.d}
            stroke="transparent"
            strokeWidth={28}
            pointerEvents="stroke"
            className="can-pluck"
            onPointerDown={pluckStart}
            onPointerMove={pluckMove}
            onPointerUp={pluckEnd}
            onPointerCancel={pluckEnd}
            aria-hidden
          />
          {(['you', 'them'] as const).map((who) => (
            <rect
              key={who}
              {...hit(who === 'you' ? you : them)}
              fill="transparent"
              role="button"
              tabIndex={0}
              aria-label={who === 'you' ? 'boop your can' : 'boop their can'}
              className="can-hit"
              onPointerDown={boop(who)}
              onKeyDown={keyBoop(who)}
            />
          ))}
        </>
      )}
    </svg>
  );
}
