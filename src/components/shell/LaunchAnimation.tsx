'use client';

/**
 * Startup animation (PLAN §3.5): "the string across the distance".
 *
 *  beat 0  0–150ms     paper only (same colour as the PWA splash: no flash)
 *  beat 1  150–550     two cans fade in at the edges, each with its own little clock (☾ 11:40 / ☀ 7:40)
 *  beat 2  550–700     a faint dotted arc (the "map") appears between them
 *  beat 3  700–1600    the string travels along the arc with a needle-dot at its tip; the arc wobbles once
 *  beat 4  1600–1950   the string reaches the right can (happy 4° tilt), pulls taut, the map fades
 *  beat 5  1950–2350   a small heart knot draws in the middle and pops into place
 *  beat 6  2350–2600   cans + string + knot gather into the compact logo, wordmark + tagline fade in,
 *                      then the overlay cross-fades to the app underneath
 *
 * Mode comes from `<html data-launch>`, set before paint by the inline script in the root layout:
 *   full (first launch) · short (~0.9s) · reduced (static fade) · skip (opened < 30 min ago, admin/dev).
 * Tap anywhere to skip. A CSS failsafe hides the overlay after 4.5s even if JS never runs.
 */

import { useAnimate, useMotionValue, type AnimationPlaybackControls, type AnimationSequence } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { brand } from '@/config/brand';
import { KEYS, local } from '@/lib/storage';
import { isStandalone } from '@/lib/pwa';
import { ease } from '@/styles/motion';
import { Can, KNOT_PATH } from '@/components/brand/Can';

type Mode = 'full' | 'short' | 'reduced' | 'skip';

/* ───────────── scene geometry (viewBox 0 0 320 240) ───────────── */
const CAN_W = 40;
const CAN_H = 48;
const CAN_TOP = 120;
const L_X = 58;
const R_X = 262;
const GATHER = 46.5; // how far each can slides inward to form the compact logo
const ARC = 'M79 142 C125 62 195 62 241 142';
const ARC_W1 = 'M79 142 C129 56 199 68 241 142';
const ARC_W2 = 'M79 142 C121 66 191 58 241 142';
const TAUT = 'M79 142 C125 150.5 195 150.5 241 142';
const GATHERED = `M${79 + GATHER} 142 C137.5 150.5 182.5 150.5 ${241 - GATHER} 142`;
const KNOT_Y = 147.4;

/** A faint dotted "map": two soft landmasses, deterministic. */
const MAP_DOTS: string = (() => {
  const blobs = [
    { x: 70, y: 96, s: 44 },
    { x: 108, y: 150, s: 30 },
    { x: 238, y: 92, s: 40 },
    { x: 268, y: 150, s: 26 },
    { x: 178, y: 196, s: 22 },
  ];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let d = '';
  for (let y = 36; y <= 210; y += 9) {
    for (let x = 14; x <= 306; x += 9) {
      const off = (y / 9) % 2 ? 4.5 : 0;
      const px = x + off;
      let v = 0;
      for (const b of blobs) v += Math.exp(-((px - b.x) ** 2 + (y - b.y) ** 2) / (2 * b.s * b.s));
      if (v + (rnd() - 0.5) * 0.25 > 0.62) d += `M${px.toFixed(1)} ${y}h0`;
    }
  }
  return d;
})();

function Clock({ cx, label, kind }: { cx: number; label: string; kind: 'moon' | 'sun' }) {
  return (
    <g>
      <rect x={cx - 31} y={78} width={62} height={22} rx={11} fill="var(--surface)" stroke="var(--line)" strokeWidth={1} />
      {kind === 'moon' ? (
        <path d={`M${cx - 15} 84.2 a5.2 5.2 0 1 0 4.6 7.6 a4.2 4.2 0 0 1 -4.6 -7.6 Z`} fill="var(--them)" />
      ) : (
        <g stroke="var(--warn)" strokeWidth={1.3} strokeLinecap="round">
          <circle cx={cx - 17} cy={89} r={2.6} fill="var(--warn)" stroke="none" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
            const r = (a * Math.PI) / 180;
            return (
              <line
                key={a}
                x1={cx - 17 + Math.cos(r) * 4.4}
                y1={89 + Math.sin(r) * 4.4}
                x2={cx - 17 + Math.cos(r) * 5.8}
                y2={89 + Math.sin(r) * 5.8}
              />
            );
          })}
        </g>
      )}
      <text
        x={cx + 6}
        y={93}
        textAnchor="middle"
        fontSize={11.5}
        fill="var(--ink)"
        style={{ fontFamily: 'var(--font-mono)', letterSpacing: '0.02em' }}
      >
        {label}
      </text>
    </g>
  );
}

export function LaunchAnimation() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [done, setDone] = useState(false);
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const controls = useRef<AnimationPlaybackControls | null>(null);
  const finishing = useRef(false);
  const progress = useMotionValue(0);

  // Read the mode the inline script chose before paint.
  useEffect(() => {
    const m = (document.documentElement.dataset.launch as Mode | undefined) ?? 'short';
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading a pre-paint DOM flag once
    setMode(m);
    if (m === 'skip') setDone(true);
  }, []);

  // Needle + string drawing are driven by one motion value (no React renders per frame).
  useEffect(() => {
    const root = scope.current;
    if (!root) return;
    const ref = root.querySelector<SVGPathElement>('[data-l="arcref"]');
    const str = root.querySelector<SVGPathElement>('[data-l="string"]');
    const needle = root.querySelector<SVGGElement>('[data-l="needle"]');
    if (!ref || !str || !needle) return;
    const L = ref.getTotalLength();
    const apply = (p: number) => {
      if (str.dataset.free === '1') return;
      str.style.strokeDasharray = `${Math.max(0.001, p * L)} ${L + 10}`;
      const pt = ref.getPointAtLength(p * L);
      needle.setAttribute('transform', `translate(${pt.x} ${pt.y})`);
    };
    apply(progress.get());
    return progress.on('change', apply);
  }, [scope, progress, mode]);

  const finish = (fast = false) => {
    if (finishing.current) return;
    finishing.current = true;
    const root = scope.current;
    if (!root) return setDone(true);
    animate(root, { opacity: 0 }, { duration: fast ? 0.2 : 0.32, ease: ease.standard }).then(() => {
      document.documentElement.dataset.launch = 'done';
      setDone(true);
    });
  };

  useEffect(() => {
    if (!mode || mode === 'skip') return;
    const root = scope.current;
    if (!root) return;
    const q = (k: string) => root.querySelector<SVGElement | HTMLElement>(`[data-l="${k}"]`)!;
    const str = q('string') as SVGPathElement;
    const standalone = isStandalone();

    const freeString = () => {
      str.dataset.free = '1';
      str.style.strokeDasharray = 'none';
    };

    const show = (k: string, at: number, duration = 0.3): AnimationSequence[number] => [q(k), { opacity: 1 }, { at, duration, ease: ease.standard }];

    let seq: AnimationSequence;
    let total: number;

    if (mode === 'reduced') {
      // Static logo: fade in 300ms, hold, fade out.
      freeString();
      str.setAttribute('d', GATHERED);
      q('canL').style.transform = `translateX(${GATHER}px)`;
      q('canR').style.transform = `translateX(${-GATHER}px)`;
      seq = [
        [q('canL'), { opacity: 1 }, { at: 0, duration: 0.3 }],
        [q('canR'), { opacity: 1 }, { at: 0, duration: 0.3 }],
        [str, { opacity: 1 }, { at: 0, duration: 0.3 }],
        [q('knot'), { opacity: 1, pathLength: 1 }, { at: 0, duration: 0.3 }],
        [q('words'), { opacity: 1 }, { at: 0, duration: 0.3 }],
      ];
      total = 0.75;
    } else if (mode === 'short') {
      seq = [
        [q('canL'), { opacity: [0, 1] }, { at: 0, duration: 0.12 }],
        [q('canR'), { opacity: [0, 1] }, { at: 0, duration: 0.12 }],
        [str, { opacity: 1 }, { at: 0.05, duration: 0.01 }],
        [q('needle'), { opacity: 1 }, { at: 0.05, duration: 0.08 }],
        [progress, 1, { at: 0.05, duration: 0.4, ease: ease.standard }],
        [q('needle'), { opacity: 0 }, { at: 0.42, duration: 0.1 }],
        [str, { d: TAUT }, { at: 0.45, duration: 0.15, ease: ease.standard }],
        [q('canRtilt'), { rotate: [0, 4, 0] }, { at: 0.43, duration: 0.25 }],
        [q('knot'), { opacity: 1, pathLength: [0, 1], scale: [0.8, 1] }, { at: 0.55, duration: 0.2, ease: ease.enter }],
        [q('canL'), { x: GATHER }, { at: 0.7, duration: 0.2, ease: ease.standard }],
        [q('canR'), { x: -GATHER }, { at: 0.7, duration: 0.2, ease: ease.standard }],
        [str, { d: GATHERED }, { at: 0.7, duration: 0.2, ease: ease.standard }],
        show('words', 0.7, 0.2),
      ];
      total = 0.9;
    } else {
      // Full ~2.6s. Installed launches start with the cans at the centre (where the splash icon was).
      const fromX = standalone ? 100 : 0;
      seq = [
        [q('canL'), standalone ? { opacity: [0, 1], x: [fromX, 0] } : { opacity: [0, 1], y: [6, 0] }, { at: 0.15, duration: 0.4, ease: ease.enter }],
        [q('canR'), standalone ? { opacity: [0, 1], x: [-fromX, 0] } : { opacity: [0, 1], y: [6, 0] }, { at: 0.23, duration: 0.4, ease: ease.enter }],
        [q('clockL'), { opacity: [0, 1], y: [4, 0] }, { at: 0.2, duration: 0.4, ease: ease.enter }],
        [q('clockR'), { opacity: [0, 1], y: [4, 0] }, { at: 0.28, duration: 0.4, ease: ease.enter }],
        [q('map'), { opacity: 1 }, { at: 0.55, duration: 0.25 }],
        [q('arc'), { opacity: 0.28 }, { at: 0.55, duration: 0.15 }],
        [str, { opacity: 1 }, { at: 0.7, duration: 0.01 }],
        [q('needle'), { opacity: 1 }, { at: 0.7, duration: 0.12 }],
        [progress, 1, { at: 0.7, duration: 0.9, ease: ease.standard }],
        [q('arc'), { d: [ARC, ARC_W1, ARC_W2, ARC] }, { at: 0.9, duration: 0.6, ease: 'easeInOut' }],
        // beat 4
        [q('needle'), { opacity: 0 }, { at: 1.55, duration: 0.15 }],
        [q('canRtilt'), { rotate: [0, 4, -1, 0] }, { at: 1.6, duration: 0.4, ease: 'easeOut' }],
        [str, { d: TAUT }, { at: 1.62, duration: 0.33, ease: ease.enter }],
        [q('arc'), { opacity: 0 }, { at: 1.6, duration: 0.3 }],
        [q('map'), { opacity: 0 }, { at: 1.65, duration: 0.35 }],
        // beat 5
        [q('knot'), { opacity: 1, pathLength: [0, 1] }, { at: 1.95, duration: 0.3, ease: ease.standard }],
        [q('knotScale'), { scale: [0.8, 1.08, 1] }, { at: 2.0, duration: 0.35, ease: 'easeOut' }],
        [q('clockL'), { opacity: 0 }, { at: 2.0, duration: 0.3 }],
        [q('clockR'), { opacity: 0 }, { at: 2.0, duration: 0.3 }],
        // beat 6
        [q('canL'), { x: GATHER }, { at: 2.35, duration: 0.28, ease: ease.standard }],
        [q('canR'), { x: -GATHER }, { at: 2.35, duration: 0.28, ease: ease.standard }],
        [str, { d: GATHERED }, { at: 2.35, duration: 0.28, ease: ease.standard }],
        show('words', 2.4, 0.3),
      ];
      total = 2.75;
    }

    // Once the string has arrived it's drawn whole (so `d` morphs aren't clipped by the dash).
    const unsub = progress.on('change', (p) => p >= 1 && freeString());
    const c = animate(seq);
    controls.current = c;
    const timer = setTimeout(() => finish(false), total * 1000 + (mode === 'reduced' ? 300 : 280));
    if (mode === 'full') local.set(KEYS.launchSeen, Date.now());
    return () => {
      unsub();
      clearTimeout(timer);
      c.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const skip = () => {
    if (finishing.current) return;
    controls.current?.complete();
    progress.set(1);
    finish(true);
  };

  if (done) return null;

  return (
    <div
      ref={scope}
      className="launch-overlay no-select"
      onPointerDown={skip}
      onKeyDown={(e) => (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') && skip()}
      role="presentation"
      aria-hidden="true"
    >
      <div className="flex w-full flex-col items-center" style={{ transform: 'translateY(-4dvh)' }}>
        <svg viewBox="0 0 320 240" className="w-[min(94vw,440px)] overflow-visible" fill="none">
          <path data-l="arcref" d={ARC} stroke="none" />
          <g data-l="map" style={{ opacity: 0 }}>
            <path d={MAP_DOTS} stroke="var(--ink)" strokeOpacity={0.13} strokeWidth={2.2} strokeLinecap="round" />
          </g>
          <path
            data-l="arc"
            d={ARC}
            stroke="var(--ink)"
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeDasharray="0.5 7"
            style={{ opacity: 0 }}
          />
          <g data-l="clockL" style={{ opacity: 0 }}>
            <Clock cx={L_X} label="11:40" kind="moon" />
          </g>
          <g data-l="clockR" style={{ opacity: 0 }}>
            <Clock cx={R_X} label="7:40" kind="sun" />
          </g>
          <path
            data-l="string"
            d={ARC}
            stroke="var(--ink)"
            strokeWidth={2.4}
            strokeLinecap="round"
            style={{ opacity: 0, strokeDasharray: '0.001 400' }}
          />
          <g data-l="needle" style={{ opacity: 0 }} transform="translate(79 142)">
            <circle r={8} fill="var(--you)" opacity={0.18} />
            <circle r={3.6} fill="var(--you)" />
          </g>
          <g transform={`translate(160 ${KNOT_Y})`}>
            <g data-l="knotScale" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
              <path
                data-l="knot"
                d={KNOT_PATH}
                transform="scale(1.3)"
                stroke="var(--you)"
                strokeWidth={2.2}
                strokeLinejoin="round"
                strokeLinecap="round"
                fill="var(--bg)"
                style={{ opacity: 0 }}
              />
            </g>
          </g>
          <g data-l="canL" style={{ opacity: 0 }}>
            <Can cx={L_X} top={CAN_TOP} w={CAN_W} h={CAN_H} tone="var(--you)" stroke={2.4} />
          </g>
          <g data-l="canR" style={{ opacity: 0 }}>
            <g data-l="canRtilt" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
              <Can cx={R_X} top={CAN_TOP} w={CAN_W} h={CAN_H} tone="var(--them)" stroke={2.4} />
            </g>
          </g>
        </svg>
        <div data-l="words" className="-mt-6 flex flex-col items-center gap-1.5 text-center" style={{ opacity: 0 }}>
          <span className="font-display font-soft text-[40px] leading-none tracking-[-0.02em] text-ink">{brand.name}</span>
          <span className="text-[15px] text-muted">{brand.tagline}</span>
        </div>
      </div>
    </div>
  );
}
