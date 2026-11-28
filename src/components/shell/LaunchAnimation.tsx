'use client';

/**
 * Launch animation: "two cans, one string, any distance."
 *
 * A small planet's horizon on oat paper; night on the left (moon, stars, 11:40 pm), morning on the
 * right (sun, 7:40 am). Two can characters stand on opposite sides of the curve.
 *
 *  hello (cold start, login, signup) ~3.0s
 *   0.05–0.9  the sky washes in, the horizon draws, moon + sun rise, the cans peek up over the curve
 *   0.8–1.0   the blush can winds up and tosses the string
 *   1.0–1.7   the string flies across a high arc, a needle-glint at its tip; both cans watch it
 *   1.7–2.0   the sage can (just woken up) catches it with a hop; the string whips taut; both blush
 *   1.95–2.3  a heart knot ties in the middle
 *   2.2–2.7   the cans walk along the curve into the logo; wordmark + tagline rise
 *   hold      breathing loop (blink, sway) until the page is ready (short cap), then a soft cross-fade
 *
 *  goodbye (logout): the overlay fades in over the app, both cans wave across a slack string, blow a
 *   heart, then gather into the logo with "see you soon." and fade out on the landing page.
 *
 *  reduced motion: a still composed logo for ~600ms, fades only.
 *
 * Cold start mode comes from `<html data-launch>` (set pre-paint in the root layout; plays once per
 * app session via sessionStorage). Replays come from `playLaunch()` (src/lib/launch.ts). Tap to skip
 * after ~0.6s. One rAF drives everything (no React render per frame). CSS failsafe in globals.css
 * hides the overlay if JS never runs; once JS runs it disables that and keeps its own hard cap.
 */

import { useEffect, useRef, useState } from 'react';
import { brand } from '@/config/brand';
import { LAUNCH_EVENT, type LaunchRequest, type LaunchVariant } from '@/lib/launch';
import { CanFigure } from '@/components/brand/CanBuddy';
import { CanRig, isStillNow } from '@/components/brand/rig';
import { KNOT_PATH, canDims } from '@/components/brand/Can';

interface Run {
  id: number;
  variant: LaunchVariant;
  cold: boolean;
  covered?: () => void;
}

const COLD: Run = { id: 0, variant: 'hello', cold: true };

/* ───────────── scene geometry (viewBox 0 0 360 400) ───────────── */
const PR = 860; // planet radius
const PCX = 180;
const PCY = 1100;
const hz = (x: number) => PCY - Math.sqrt(PR * PR - (x - PCX) * (x - PCX));
const tangent = (x: number) => (Math.asin((x - PCX) / PR) * 180) / Math.PI;
const CAN_W = 44;
const CAN_H = 56;
const L_X = 78;
const R_X = 282;
const CAN_TOP = 190;
const GATHER = 42;
const LOGO_LEAN = 3;
const r2 = (v: number) => Math.round(v * 100) / 100;

const HORIZON = `M-40 ${r2(hz(-40))} A${PR} ${PR} 0 0 1 400 ${r2(hz(400))}`;
const GROUND = `${HORIZON} V430 H-40 Z`;
const ABOVE = `M-60 -80 H420 V${r2(hz(420) + 4)} A${PR} ${PR + 4} 0 0 0 -60 ${r2(hz(-60) + 4)} Z`;

const STARS: Array<[number, number, number]> = [
  [22, 58, 1],
  [104, 44, 0.8],
  [132, 100, 0.65],
  [30, 152, 0.6],
  [152, 60, 0.9],
  [92, 138, 0.5],
];
const SPARKLE = 'M0 -5 L1.1 -1.1 L5 0 L1.1 1.1 L0 5 L-1.1 1.1 L-5 0 L-1.1 -1.1 Z';

/* ───────────── easing ───────────── */
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const eOut = (x: number) => 1 - (1 - x) ** 3;
const eIO = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * x);
const eBack = (x: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2;
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const A = (a: number, b: number) => 1 - 3 * b + 3 * a;
  const B = (a: number, b: number) => 3 * b - 6 * a;
  const C = (a: number) => 3 * a;
  const calc = (t: number, a: number, b: number) => ((A(a, b) * t + B(a, b)) * t + C(a)) * t;
  const slope = (t: number, a: number, b: number) => 3 * A(a, b) * t * t + 2 * B(a, b) * t + C(a);
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const s = slope(t, x1, x2);
      if (Math.abs(s) < 1e-6) break;
      t -= (calc(t, x1, x2) - x) / s;
    }
    return calc(clamp01(t), y1, y2);
  };
}
const eStd = bezier(0.32, 0.72, 0, 1);

type P = { x: number; y: number };
const qPoint = (a: P, c: P, b: P, p: number): P => ({
  x: (1 - p) ** 2 * a.x + 2 * (1 - p) * p * c.x + p * p * b.x,
  y: (1 - p) ** 2 * a.y + 2 * (1 - p) * p * c.y + p * p * b.y,
});
const arcCtrl = (a: P, b: P): P => ({ x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 190 });

/** Everything the scene shows at one instant (computed by a variant's timeline). */
interface Frame {
  sky: number;
  horizon: number;
  moon: number;
  sun: number;
  dim: number;
  clocks: number;
  youDrop: number;
  themDrop: number;
  youOp: number;
  themOp: number;
  gather: number;
  windup: number;
  /** 'none' hidden · 'travel' partial arc · 'full' whole string (blended from the arc by `whip`). */
  string: 'none' | 'travel' | 'full';
  travel: number;
  whip: number;
  sag: number;
  route: number;
  needle: number;
  knot: number;
  words: number;
}

const FINAL: Frame = {
  sky: 1,
  horizon: 1,
  moon: 1,
  sun: 1,
  dim: 1,
  clocks: 0,
  youDrop: 0,
  themDrop: 0,
  youOp: 1,
  themOp: 1,
  gather: 1,
  windup: 0,
  string: 'full',
  travel: 1,
  whip: 1,
  sag: 8,
  route: 0,
  needle: 0,
  knot: 1,
  words: 1,
};

/* hello */
const HELLO_END = 2.72;
function helloFrame(T: number): Frame {
  const youUp = seg(T, 0.3, 0.8);
  const themUp = seg(T, 0.42, 0.92);
  let windup = 0;
  if (T < 0.98) windup = -7 * eOut(seg(T, 0.82, 0.98));
  else if (T < 1.25) windup = lerp(-7, 3, eOut(seg(T, 0.98, 1.25)));
  else windup = 3 * (1 - eIO(seg(T, 1.25, 1.6)));
  return {
    sky: eOut(seg(T, 0.05, 0.6)),
    horizon: eStd(seg(T, 0.1, 0.75)),
    moon: eOut(seg(T, 0.2, 0.8)),
    sun: eOut(seg(T, 0.28, 0.88)),
    dim: eStd(seg(T, 2.1, 2.55)),
    clocks: eOut(seg(T, 0.5, 0.9)) * (1 - eStd(seg(T, 2.1, 2.4))),
    youDrop: (1 - eBack(youUp)) * 34,
    themDrop: (1 - eBack(themUp)) * 34,
    youOp: seg(T, 0.3, 0.42),
    themOp: seg(T, 0.42, 0.54),
    gather: eStd(seg(T, 2.2, 2.62)),
    windup,
    string: T < 0.98 ? 'none' : T < 1.7 ? 'travel' : 'full',
    travel: eIO(seg(T, 0.98, 1.7)),
    whip: eBack(seg(T, 1.7, 2.02)),
    sag: T < 2.2 ? 9 : 8,
    route: 0.32 * seg(T, 0.85, 1.0) * (1 - seg(T, 1.7, 1.95)),
    needle: seg(T, 0.98, 1.06) * (1 - seg(T, 1.68, 1.82)),
    knot: seg(T, 1.95, 2.28),
    words: eOut(seg(T, 2.32, 2.72)),
  };
}

/* goodbye */
const BYE_END = 2.25;
function byeFrame(T: number): Frame {
  const dim = eStd(seg(T, 1.55, 2.0));
  return {
    ...FINAL,
    dim,
    clocks: 1 - eStd(seg(T, 1.5, 1.8)),
    gather: eStd(seg(T, 1.5, 2.0)),
    sag: T < 1.5 ? 44 : 8,
    knot: seg(T, 1.75, 2.05),
    words: eOut(seg(T, 1.85, 2.25)),
  };
}

function Clock({ cx, y, label }: { cx: number; y: number; label: string }) {
  return (
    <g>
      <rect x={cx - 31} y={y} width={62} height={20} rx={10} fill="var(--surface)" stroke="var(--line)" strokeWidth={1} />
      <text x={cx} y={y + 13.6} textAnchor="middle" fontSize={10.5} fill="var(--ink)" style={{ fontFamily: 'var(--font-mono)', letterSpacing: '0.02em' }}>
        {label}
      </text>
    </g>
  );
}

export function LaunchAnimation() {
  const [run, setRun] = useState<Run | null>(COLD);
  const [rigs] = useState(
    () => [new CanRig(canDims(L_X, CAN_TOP, CAN_W, CAN_H, 'right'), 'idle'), new CanRig(canDims(R_X, CAN_TOP, CAN_W, CAN_H, 'left'), 'sleepy')] as const,
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  // Replays on demand (login / signup / logout).
  useEffect(() => {
    const on = (e: Event) => {
      const req = (e as CustomEvent<LaunchRequest>).detail;
      if (!req) return;
      const id = nextId.current++;
      setRun({ id, variant: req.variant, cold: false, covered: req.covered });
    };
    window.addEventListener(LAUNCH_EVENT, on);
    return () => window.removeEventListener(LAUNCH_EVENT, on);
  }, []);

  useEffect(() => {
    if (!run) return;
    const root = rootRef.current;
    if (!root) return;
    const html = document.documentElement;
    const q = <T extends Element>(k: string) => root.querySelector<T>(`[data-l="${k}"]`)!;
    const [you, them] = rigs;

    let raf = 0;
    let stopped = false;
    const finish = () => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(raf);
      html.dataset.launch = 'done';
      run.covered?.();
      setRun((r) => (r && r.id === run.id ? null : r));
    };

    // Cold start: honour the pre-paint decision (skip on in-app reloads, admin/dev, or a very late hydration
    // where the CSS failsafe already hid the overlay).
    const mode = html.dataset.launch;
    if (run.cold && (mode !== 'full' && mode !== 'reduced')) {
      raf = requestAnimationFrame(finish);
      return () => cancelAnimationFrame(raf);
    }
    if (run.cold && performance.now() > 4200) {
      raf = requestAnimationFrame(finish);
      return () => cancelAnimationFrame(raf);
    }

    const reduced = run.cold ? mode === 'reduced' || isStillNow() : isStillNow();
    const wasOpaque = !run.cold && root.dataset.js !== undefined && Number(root.style.opacity || '0') > 0.95;
    root.setAttribute('data-js', '');
    if (!run.cold) html.dataset.launch = 'replay';
    const fadeIn = run.cold || wasOpaque ? 0 : reduced ? 0.2 : 0.28;
    const sceneDelay = run.cold || run.variant === 'goodbye' ? 0 : 0.12;
    const end = reduced ? 0.6 : run.variant === 'goodbye' ? BYE_END : HELLO_END;
    const startPath = location.pathname;

    const el = {
      sky: q<HTMLElement>('sky'),
      scene: q<HTMLElement>('scene'),
      words: q<HTMLElement>('words'),
      horizon: q<SVGPathElement>('horizon'),
      ground: q<SVGPathElement>('ground'),
      moon: q<SVGGElement>('moon'),
      sun: q<SVGGElement>('sun'),
      rays: q<SVGGElement>('rays'),
      stars: Array.from(root.querySelectorAll<SVGGElement>('[data-l="star"]')),
      clockL: q<SVGGElement>('clockL'),
      clockR: q<SVGGElement>('clockR'),
      cans: q<SVGGElement>('cans'),
      route: q<SVGPathElement>('route'),
      string: q<SVGPathElement>('string'),
      needle: q<SVGGElement>('needle'),
      knot: q<SVGGElement>('knot'),
      knotPath: q<SVGPathElement>('knotPath'),
    };
    const HL = el.horizon.getTotalLength();
    const KL = el.knotPath.getTotalLength();
    el.horizon.style.strokeDasharray = `${HL} ${HL}`;
    el.knotPath.style.strokeDasharray = `${KL} ${KL}`;
    const tagline = run.variant === 'goodbye' ? 'see you soon. the string stays.' : brand.tagline;
    const tag = root.querySelector<HTMLElement>('[data-l="tag"]');
    if (tag) tag.textContent = tagline;

    const hello = run.variant === 'hello' && !reduced;
    if (hello) el.cans.setAttribute('clip-path', 'url(#tc-launch-above)');
    else el.cans.removeAttribute('clip-path');

    you.reset(reduced ? 'idle' : run.variant === 'goodbye' ? 'happy' : 'idle');
    them.reset(reduced ? 'idle' : run.variant === 'goodbye' ? 'happy' : 'sleepy');
    if (reduced) {
      you.setBlush(0.75);
      them.setBlush(0.75);
    }

    const sim = { ox: 0, oy: run.variant === 'goodbye' ? 44 : 9, vx: 0, vy: 0 };
    const fired = new Set<string>();
    const once = (k: string, at: number, T: number, fn: () => void) => {
      if (T >= at && !fired.has(k)) {
        fired.add(k);
        fn();
      }
    };

    let exitAt = -1;
    let exitDur = 0.34;
    let holdStart = -1;
    let skippable = false;
    let coveredCalled = false;
    const callCovered = () => {
      if (coveredCalled) return;
      coveredCalled = true;
      run.covered?.();
    };
    if (fadeIn === 0) callCovered();

    const ready = (hold: number) => {
      if (reduced) return hold > 0 && (run.cold ? document.readyState === 'complete' || hold > 0.6 : true);
      if (hold < 0.12) return false;
      if (run.cold) return document.readyState === 'complete' || hold > 2;
      return location.pathname !== startPath || hold > 0.9;
    };

    const stageEvents = (S: number) => {
      if (run.variant === 'hello') {
        once('lookToss', 0.6, S, () => you.lookAt(them.facePoint()));
        once('windup', 0.82, S, () => you.setArms(null, -150));
        once('toss', 0.98, S, () => {
          you.setArms(null, -70);
          you.impulse(1.8);
        });
        once('arms0', 1.3, S, () => you.setArms(null, null));
        once('catch', 1.7, S, () => {
          them.hop(6);
          them.setMood('happy');
          them.setArms(122, null);
          you.setMood('happy');
          you.setBlush(0.9);
          them.setBlush(0.9);
          you.lookAt(them.facePoint());
          them.lookAt(you.facePoint());
        });
        once('arms1', 2.05, S, () => them.setArms(null, null));
        once('looks0', 2.3, S, () => {
          you.lookAt(null);
          them.lookAt(null);
        });
        once('settle', 2.45, S, () => {
          you.setMood('idle');
          them.setMood('idle');
          you.setBlush(0.75);
          them.setBlush(0.75);
        });
      } else {
        once('look', 0.1, S, () => {
          you.lookAt(them.facePoint());
          them.lookAt(you.facePoint());
        });
        once('wave', 0.25, S, () => {
          you.setWave(true);
          them.setWave(true);
        });
        once('love', 1.0, S, () => {
          you.setMood('love');
          them.setMood('love');
        });
        once('unwave', 1.45, S, () => {
          you.setWave(false);
          them.setWave(false);
          you.setMood('idle');
          them.setMood('idle');
          you.setBlush(0.75);
          them.setBlush(0.75);
          you.lookAt(null);
          them.lookAt(null);
        });
      }
    };

    const apply = (f: Frame, S: number, dt: number, still: boolean) => {
      el.sky.style.opacity = String(f.sky);
      el.horizon.style.strokeDashoffset = String(HL * (1 - f.horizon));
      el.ground.setAttribute('opacity', String(r2(f.horizon)));
      el.moon.setAttribute('opacity', String(r2(f.moon * (1 - 0.4 * f.dim))));
      el.moon.setAttribute('transform', `translate(${r2(-12 * f.dim)} ${r2((1 - f.moon) * 12)})`);
      el.sun.setAttribute('opacity', String(r2(f.sun * (1 - 0.4 * f.dim))));
      el.sun.setAttribute('transform', `translate(${r2(12 * f.dim)} ${r2((1 - f.sun) * 12)})`);
      el.rays.setAttribute('transform', `rotate(${r2(still ? 0 : S * 9)} 300 90)`);
      el.stars.forEach((s, i) => {
        const tw = still ? 0.8 : 0.35 + 0.65 * (0.5 + 0.5 * Math.sin((S * Math.PI * 2) / 2.6 + i * 1.7));
        s.setAttribute('opacity', String(r2(f.moon * (1 - 0.5 * f.dim) * tw * STARS[i][2])));
      });
      el.clockL.setAttribute('opacity', String(r2(f.clocks)));
      el.clockR.setAttribute('opacity', String(r2(f.clocks)));

      // cans walk along the curve into the logo
      const yx = GATHER * f.gather;
      const tx = -GATHER * f.gather;
      you.place(yx, hz(L_X + yx) - hz(L_X) + f.youDrop, lerp(tangent(L_X + yx), LOGO_LEAN, f.gather) + f.windup, f.youOp);
      them.place(tx, hz(R_X + tx) - hz(R_X) + f.themDrop, lerp(tangent(R_X + tx), -LOGO_LEAN, f.gather), f.themOp);
      if (still) {
        you.renderStill();
        them.renderStill();
      } else {
        you.update(S, dt);
        them.update(S, dt);
      }

      // string
      const A = you.holePoint();
      const B = them.holePoint();
      const mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
      if (still) {
        sim.ox = 0;
        sim.oy = f.sag;
      } else {
        const TAU = Math.PI * 2;
        const slack = f.sag > 20 ? 1.8 : 1;
        const tX = 1.6 * slack * Math.sin((S * TAU) / 6.5);
        const tY = f.sag + 1.2 * slack * Math.sin((S * TAU) / 4.9 + 1);
        sim.vx += (-170 * (sim.ox - tX) - 8 * sim.vx) * dt;
        sim.vy += (-170 * (sim.oy - tY) - 8 * sim.vy) * dt;
        sim.ox += sim.vx * dt;
        sim.oy += sim.vy * dt;
      }
      const arc = arcCtrl(A, B);
      el.route.setAttribute('d', `M${r2(A.x)} ${r2(A.y)} Q${r2(arc.x)} ${r2(arc.y)} ${r2(B.x)} ${r2(B.y)}`);
      el.route.setAttribute('opacity', String(r2(f.route)));
      let curveMid = { x: mid.x + sim.ox, y: mid.y + sim.oy };
      if (f.string === 'none') {
        el.string.setAttribute('opacity', '0');
      } else if (f.string === 'travel') {
        const p = Math.max(0.001, f.travel);
        const c1 = { x: lerp(A.x, arc.x, p), y: lerp(A.y, arc.y, p) };
        const end = qPoint(A, arc, B, p);
        el.string.setAttribute('opacity', '1');
        el.string.setAttribute('d', `M${r2(A.x)} ${r2(A.y)} Q${r2(c1.x)} ${r2(c1.y)} ${r2(end.x)} ${r2(end.y)}`);
        el.needle.setAttribute('transform', `translate(${r2(end.x)} ${r2(end.y)})`);
        el.needle.querySelector('[data-l="glint"]')?.setAttribute('transform', `rotate(${r2(S * 420)}) scale(${r2(0.85 + 0.25 * Math.sin(S * 22))})`);
        you.lookAt(end);
        them.lookAt(end);
      } else {
        const phys = { x: mid.x + 2 * sim.ox, y: mid.y + 2 * sim.oy };
        const c = { x: lerp(arc.x, phys.x, f.whip), y: lerp(arc.y, phys.y, f.whip) };
        curveMid = qPoint(A, c, B, 0.5);
        el.string.setAttribute('opacity', '1');
        el.string.setAttribute('d', `M${r2(A.x)} ${r2(A.y)} Q${r2(c.x)} ${r2(c.y)} ${r2(B.x)} ${r2(B.y)}`);
      }
      el.needle.setAttribute('opacity', String(r2(f.needle)));

      // knot
      const kp = f.knot;
      const ang = (Math.atan2(B.y - A.y, B.x - A.x) * 180) / Math.PI;
      const pop = kp <= 0 ? 0 : 0.55 + 0.45 * eBack(clamp01(kp * 1.15));
      el.knot.setAttribute('opacity', String(r2(clamp01(kp * 4))));
      el.knot.setAttribute('transform', `translate(${r2(curveMid.x)} ${r2(curveMid.y + 1.5)}) rotate(${r2(ang - (1 - kp) * 28)}) scale(${r2(1.3 * pop)})`);
      el.knotPath.style.strokeDashoffset = String(KL * (1 - eOut(clamp01(kp * 1.4))));
      el.knotPath.setAttribute('fill-opacity', String(r2(seg(kp, 0.5, 1))));

      el.words.style.opacity = String(r2(f.words));
      el.words.style.transform = `translateY(${r2((1 - f.words) * 10)}px)`;
    };

    let last = 0;
    let T = 0;
    const loop = (now: number) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      T += dt;

      // overlay opacity: fade in (replays), cross-fade out at the end
      let op = fadeIn ? eOut(seg(T, 0, fadeIn)) : 1;
      if (fadeIn && T >= fadeIn) callCovered();
      if (!skippable && T >= Math.max(0.6, fadeIn)) {
        skippable = true;
        root.setAttribute('data-skippable', '');
      }
      const S = Math.max(0, T - fadeIn * 0.5 - sceneDelay);
      if (exitAt >= 0) {
        const e = seg(T, exitAt, exitAt + exitDur);
        op *= 1 - eStd(e);
        el.scene.style.transform = `scale(${r2(1 + 0.03 * eOut(e))})`;
        if (e >= 1) {
          root.style.opacity = '0';
          finish();
          return;
        }
      }
      root.style.opacity = String(Math.round(op * 1000) / 1000);

      if (reduced) apply(FINAL, S, dt, true);
      else {
        stageEvents(S);
        const f = run.variant === 'goodbye' ? byeFrame(S) : helloFrame(S);
        if (hello && S > 1.0 && fired.has('toss') && el.cans.hasAttribute('clip-path')) el.cans.removeAttribute('clip-path');
        apply(f, S, dt, false);
      }

      if (exitAt < 0 && S >= end) {
        if (holdStart < 0) holdStart = T;
        if (ready(T - holdStart)) {
          exitAt = T;
          exitDur = reduced ? 0.3 : 0.38;
        }
      }
      raf = requestAnimationFrame(loop);
    };

    const skip = () => {
      if (!skippable || exitAt >= 0) return;
      callCovered();
      exitAt = T;
      exitDur = 0.24;
    };
    root.addEventListener('pointerdown', skip);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') skip();
    };
    window.addEventListener('keydown', onKey);

    raf = requestAnimationFrame(loop);
    const cap = setTimeout(finish, 9000);
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      clearTimeout(cap);
      root.removeEventListener('pointerdown', skip);
      window.removeEventListener('keydown', onKey);
      callCovered();
    };
  }, [run, rigs]);

  if (!run) return null;

  const [you, them] = rigs;
  return (
    <div ref={rootRef} className="launch-overlay no-select" role="presentation" aria-hidden="true">
      <div data-l="sky" className="launch-sky" />
      <div className="launch-stage">
        <div data-l="scene" className="launch-scene">
          <svg viewBox="0 0 360 400" fill="none" preserveAspectRatio="xMidYMid meet">
            <defs>
              <clipPath id="tc-launch-above">
                <path d={ABOVE} />
              </clipPath>
              <linearGradient id="tc-launch-ground" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" style={{ stopColor: 'var(--surface-2)', stopOpacity: 0.95 }} />
                <stop offset="0.55" style={{ stopColor: 'var(--surface-2)', stopOpacity: 0.35 }} />
                <stop offset="1" style={{ stopColor: 'var(--surface-2)', stopOpacity: 0 }} />
              </linearGradient>
              <radialGradient id="tc-launch-glow">
                <stop offset="0" style={{ stopColor: 'var(--butter)', stopOpacity: 0.9 }} />
                <stop offset="1" style={{ stopColor: 'var(--butter)', stopOpacity: 0 }} />
              </radialGradient>
            </defs>

            {/* night: stars + moon */}
            {STARS.map(([x, y, s], i) => (
              <g key={i} data-l="star" opacity={0} transform={`translate(${x} ${y}) scale(${s * 0.7})`}>
                <path d={SPARKLE} fill="var(--butter)" stroke="var(--latte)" strokeWidth={0.6} strokeLinejoin="round" />
              </g>
            ))}
            <g data-l="moon" opacity={0}>
              <g transform="translate(60 92) rotate(-18)">
                <path d="M0 -15 A15 15 0 0 0 0 15 A19 19 0 0 1 0 -15 Z" fill="var(--butter)" stroke="var(--ink)" strokeWidth={1.3} strokeLinejoin="round" />
                <path d="M-8.5 -1.5 q2 1.8 4 0" stroke="var(--ink)" strokeWidth={1.1} strokeLinecap="round" />
                <ellipse cx={-7.6} cy={3} rx={1.8} ry={1} fill="var(--you)" opacity={0.6} />
              </g>
            </g>
            <g data-l="clockL" opacity={0}>
              <Clock cx={60} y={118} label="11:40 pm" />
            </g>

            {/* morning: sun */}
            <g data-l="sun" opacity={0}>
              <circle cx={300} cy={90} r={30} fill="url(#tc-launch-glow)" opacity={0.6} />
              <g data-l="rays" stroke="var(--latte)" strokeWidth={1.4} strokeLinecap="round">
                {Array.from({ length: 10 }, (_, i) => {
                  const a = (i * Math.PI * 2) / 10;
                  return <line key={i} x1={r2(300 + Math.cos(a) * 18)} y1={r2(90 + Math.sin(a) * 18)} x2={r2(300 + Math.cos(a) * 23)} y2={r2(90 + Math.sin(a) * 23)} />;
                })}
              </g>
              <circle cx={300} cy={90} r={13} fill="var(--butter)" stroke="var(--ink)" strokeWidth={1.3} />
            </g>
            <g data-l="clockR" opacity={0}>
              <Clock cx={300} y={118} label="7:40 am" />
            </g>

            {/* the planet's curve */}
            <path data-l="ground" d={GROUND} fill="url(#tc-launch-ground)" opacity={0} />
            <path data-l="horizon" d={HORIZON} stroke="var(--latte)" strokeWidth={1.3} strokeLinecap="round" opacity={0.7} style={{ strokeDasharray: '1 2000', strokeDashoffset: 2000 }} />
            <path data-l="route" d="M0 0" stroke="var(--ink)" strokeWidth={1.3} strokeLinecap="round" strokeDasharray="0.5 6" opacity={0} />

            <g data-l="cans">
              <CanFigure rig={you} who="you" />
              <CanFigure rig={them} who="them" />
            </g>

            <path data-l="string" d="M0 0" stroke="var(--latte)" strokeWidth={2.4} strokeLinecap="round" opacity={0} />
            <g data-l="needle" opacity={0}>
              <circle r={9} fill="url(#tc-launch-glow)" />
              <g data-l="glint">
                <path d={SPARKLE} fill="var(--butter)" stroke="var(--latte)" strokeWidth={0.5} />
              </g>
              <circle r={2} fill="var(--you)" />
            </g>
            <g data-l="knot" opacity={0}>
              <path data-l="knotPath" d={KNOT_PATH} stroke="var(--you)" strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" fill="var(--bg)" fillOpacity={0} />
            </g>
          </svg>
          <div data-l="words" className="launch-words">
            <span className="launch-name">{brand.name}</span>
            <span data-l="tag" className="launch-tag">
              {brand.tagline}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
