'use client';
/**
 * The can "rig": all per-frame character motion for one tin can, written straight to SVG attributes
 * (no React render per frame). Owners (CanBuddy, CanPair, LaunchAnimation) drive one or more rigs
 * from a single rAF via `useFrameLoop`, or call `renderStill()` under reduced motion.
 */
import { useReducedMotion } from 'motion/react';
import { useEffect, useRef, useSyncExternalStore, type RefObject } from 'react';
import type { CanDims } from './Can';

export type CanMood = 'idle' | 'happy' | 'cheer' | 'sleepy' | 'sad' | 'thinking' | 'love';

export const LAYERS = ['eyeOpen', 'eyeJoy', 'eyeClosed', 'brows', 'mSmile', 'mGrin', 'mO', 'mFrown', 'mFlat', 'zz', 'heart', 'cheeks'] as const;
export type Layer = (typeof LAYERS)[number];
export type Layers = Record<Layer, number>;

const ZERO: Layers = { eyeOpen: 0, eyeJoy: 0, eyeClosed: 0, brows: 0, mSmile: 0, mGrin: 0, mO: 0, mFrown: 0, mFlat: 0, zz: 0, heart: 0, cheeks: 0 };

/** Expression layer opacities for a mood. */
export function moodLayers(m: CanMood, booped = false, blush = 0): Layers {
  const L: Layers = { ...ZERO };
  if (booped) {
    L.eyeJoy = 1;
    L.mGrin = 1;
    L.cheeks = 0.85;
  } else {
    switch (m) {
      case 'happy':
        L.eyeOpen = 1;
        L.mGrin = 1;
        L.cheeks = 0.7;
        break;
      case 'cheer':
        L.eyeJoy = 1;
        L.mGrin = 1;
        L.cheeks = 0.8;
        break;
      case 'sleepy':
        L.eyeClosed = 1;
        L.mO = 0.85;
        L.cheeks = 0.35;
        L.zz = 1;
        break;
      case 'sad':
        L.eyeOpen = 1;
        L.brows = 1;
        L.mFrown = 1;
        L.cheeks = 0.2;
        break;
      case 'thinking':
        L.eyeOpen = 1;
        L.mFlat = 1;
        L.cheeks = 0.3;
        break;
      case 'love':
        L.eyeOpen = 1;
        L.mSmile = 1;
        L.cheeks = 1;
        L.heart = 1;
        break;
      default:
        L.eyeOpen = 1;
        L.mSmile = 1;
        L.cheeks = 0.45;
    }
  }
  L.cheeks = Math.max(L.cheeks, blush);
  return L;
}

const ARM_REST = 26;
/** Tiny PRNG: Math.random during render trips Next's prerender check; this keeps rigs deterministic until animated. */
let seed = 0x2f6e2b1;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const rnd = (a: number, b: number) => a + rand() * (b - a);
const f3 = (v: number) => Math.round(v * 1000) / 1000;

export function armRest(): [number, number] {
  return [ARM_REST, -ARM_REST];
}

export class CanRig {
  readonly d: CanDims;
  mood: CanMood;
  private n: Record<string, SVGElement | undefined> = {};
  private cur: Layers;
  private written: Partial<Record<string, string>> = {};
  private t = 0;
  // owner placement
  private ox = 0;
  private oy = 0;
  private leanDeg = 0;
  private alpha = 1;
  // expression state
  private boopUntil = -1;
  private stillBooped = false;
  private blush = 0;
  private waving = false;
  private armOv: [number | null, number | null] = [null, null];
  private look: { x: number; y: number } | null = null;
  private eye = { x: 0, y: 0 };
  private glance = { x: 0, y: 0 };
  private nextGlance = 0;
  private glanceEnd = 0;
  private nextBlink = 0;
  private blinkStart = -1;
  private doubleBlink = false;
  // body
  private sq = 0;
  private sqV = 0;
  private hopStart = -1;
  private hopDur = 0.42;
  private hopH = 5;
  private nextHop = 0;
  private moodRot = 0;
  private arm: [number, number] = armRest();
  private phase = rand() * 10;
  /** Current body pose (for string attachment). */
  pose = { y: 0, rot: 0, sx: 1, sy: 1 };

  constructor(d: CanDims, mood: CanMood = 'idle') {
    this.d = d;
    this.mood = mood;
    this.cur = moodLayers(mood);
    this.reset(mood);
  }

  attach(el: SVGGElement | null): void {
    this.n = {};
    this.written = {};
    if (!el) return;
    this.n.root = el;
    el.querySelectorAll('[data-p]').forEach((e) => {
      this.n[e.getAttribute('data-p')!] = e as SVGElement;
    });
  }

  /** Back to a calm rest state (used by the launch between runs). */
  reset(mood: CanMood = 'idle'): void {
    this.mood = mood;
    this.t = 0;
    this.boopUntil = -1;
    this.blush = 0;
    this.waving = false;
    this.armOv = [null, null];
    this.look = null;
    this.sq = 0;
    this.sqV = 0;
    this.hopStart = -1;
    this.nextBlink = rnd(0.9, 3);
    this.nextGlance = rnd(2.5, 5);
    this.glanceEnd = 0;
    this.blinkStart = -1;
    this.nextHop = 0.3;
  }

  setMood(m: CanMood): void {
    if (m !== this.mood) {
      this.mood = m;
      this.nextHop = this.t + 0.15;
    }
  }
  setBlush(v: number): void {
    this.blush = v;
  }
  setWave(on: boolean): void {
    this.waving = on;
  }
  /** Override arm angles in degrees (null = mood default). Left arm +, right arm −. */
  setArms(l: number | null, r: number | null): void {
    this.armOv = [l, r];
  }
  /** Look at a point in the owner's SVG coordinates (null = free glances). */
  lookAt(p: { x: number; y: number } | null): void {
    this.look = p;
  }
  place(x: number, y: number, lean = 0, opacity = 1): void {
    this.ox = x;
    this.oy = y;
    this.leanDeg = lean;
    this.alpha = opacity;
  }
  hop(h = 5, delay = 0, dur = 0.42): void {
    this.hopStart = this.t + delay;
    this.hopH = h;
    this.hopDur = dur;
  }
  impulse(v: number): void {
    this.sqV += v;
  }
  boop(): void {
    this.boopUntil = this.t + 0.7;
    this.sqV -= 2.6;
    this.hop(4.5, 0.06);
  }
  /** Reduced-motion boop: just the ^ ^ face, no movement. */
  setStillBoop(on: boolean): void {
    this.stillBooped = on;
  }

  /** World position of the string hole, including the current pose and placement. */
  holePoint(): { x: number; y: number } {
    const d = this.d;
    const { y, rot, sx, sy } = this.pose;
    const px = (d.hole.x - d.cx) * sx;
    const py = (d.hole.y - d.bottom) * sy;
    const a = (rot * Math.PI) / 180;
    return {
      x: d.cx + px * Math.cos(a) - py * Math.sin(a) + this.ox,
      y: d.bottom + y + px * Math.sin(a) + py * Math.cos(a) + this.oy,
    };
  }
  /** Face centre in world coordinates (for other characters to look at). */
  facePoint(): { x: number; y: number } {
    return { x: this.d.faceX + this.ox, y: this.d.eyeY + this.oy + this.pose.y };
  }

  private attr(key: string, name: string, value: string): void {
    const el = this.n[key];
    if (!el) return;
    const k = key + '|' + name;
    if (this.written[k] === value) return;
    this.written[k] = value;
    el.setAttribute(name, value);
  }

  private moodPose(t: number): number {
    const s = this.d.sign || 1;
    const TAU = Math.PI * 2;
    switch (this.mood) {
      case 'sleepy':
        return 2.4 * Math.sin((t * TAU) / 7);
      case 'sad':
        return 3.2 * s;
      case 'thinking':
        return -2 * s + 0.6 * Math.sin((t * TAU) / 5);
      case 'love':
        return 2.4 * Math.sin((t * TAU) / 2.8);
      case 'happy':
        return 1.3 * Math.sin((t * TAU) / 3);
      case 'cheer':
        return 1.5 * Math.sin((t * TAU) / 1.3);
      default:
        return 0.6 * Math.sin((t * TAU) / 6);
    }
  }

  private eyeBias(): { x: number; y: number } | null {
    const s = this.d.sign || 1;
    switch (this.mood) {
      case 'thinking':
        return { x: -0.55 * s, y: -0.95 };
      case 'sad':
        return { x: 0.15 * s, y: 0.85 };
      case 'love':
        return { x: 0.75 * s, y: -0.1 };
      case 'sleepy':
        return { x: 0, y: 0.2 };
      default:
        return null;
    }
  }

  private armTargets(t: number, booped: boolean): [number, number] {
    let [l, r] = armRest();
    const s = this.d.sign || 1;
    if (this.mood === 'cheer' || booped) {
      l = 148 + 12 * Math.sin(t * 9);
      r = -148 - 12 * Math.sin(t * 9 + 1);
    } else if (this.mood === 'sad' || this.mood === 'sleepy') {
      l = 8;
      r = -8;
    } else if (this.mood === 'thinking') {
      if (s > 0) r = -62;
      else l = 62;
    } else if (this.mood === 'love') {
      l = 40;
      r = -40;
    }
    if (this.waving) {
      const wv = 142 + 26 * Math.sin(t * Math.PI * 2 * 1.7);
      if (s > 0) l = wv;
      else r = -wv;
    }
    if (this.armOv[0] !== null) l = this.armOv[0];
    if (this.armOv[1] !== null) r = this.armOv[1];
    return [l, r];
  }

  private writeArms(): void {
    const d = this.d;
    const sl = d.x0 + d.w * 0.07;
    const sr = d.x1 - d.w * 0.07;
    this.attr('armL', 'transform', `rotate(${f3(this.arm[0])} ${f3(sl)} ${f3(d.shoulderY)})`);
    this.attr('armR', 'transform', `rotate(${f3(this.arm[1])} ${f3(sr)} ${f3(d.shoulderY)})`);
  }

  private writeEyes(lid: number): void {
    const d = this.d;
    const ex = this.eye.x * d.w * 0.06;
    const ey = this.eye.y * d.w * 0.045;
    this.attr('eyes', 'transform', `translate(${f3(ex)} ${f3(ey)})`);
    this.attr('face', 'transform', `translate(${f3(ex * 0.4)} ${f3(ey * 0.4)})`);
    const blink = lid >= 0.999 ? '' : `translate(0 ${f3(d.eyeY)}) scale(1 ${f3(lid)}) translate(0 ${f3(-d.eyeY)})`;
    this.attr('eyeL', 'transform', blink);
    this.attr('eyeR', 'transform', blink);
  }

  private writeBody(): void {
    const d = this.d;
    const { y, rot, sx, sy } = this.pose;
    this.attr(
      'body',
      'transform',
      `translate(${f3(d.cx)} ${f3(d.bottom + y)}) rotate(${f3(rot)}) scale(${f3(sx)} ${f3(sy)}) translate(${f3(-d.cx)} ${f3(-d.bottom)})`,
    );
    const lift = Math.min(1, -y / 10);
    const sh = 1 - lift * 0.3;
    const sy0 = d.bottom + d.ry * 0.35;
    this.attr('shadow', 'transform', `translate(${f3(d.cx)} ${f3(sy0)}) scale(${f3(sh)} ${f3(sh)}) translate(${f3(-d.cx)} ${f3(-sy0)})`);
    this.attr('shadow', 'opacity', String(f3(0.16 * (1 - lift * 0.5))));
    this.attr('root', 'transform', `translate(${f3(this.ox)} ${f3(this.oy)})`);
    this.attr('root', 'opacity', String(f3(this.alpha)));
  }

  private writeLayers(L: Layers): void {
    for (const k of LAYERS) this.attr(k, 'opacity', String(Math.round(L[k] * 1000) / 1000));
  }

  update(t: number, dt: number): void {
    this.t = t;
    const d = this.d;
    const booped = t < this.boopUntil;
    const tgt = moodLayers(this.mood, booped, this.blush);
    const k = 1 - Math.exp(-dt * 14);
    for (const key of LAYERS) this.cur[key] += (tgt[key] - this.cur[key]) * k;
    this.writeLayers(this.cur);

    // blink
    let lid = 1;
    if (this.blinkStart < 0 && t >= this.nextBlink) this.blinkStart = t;
    if (this.blinkStart >= 0) {
      const p = (t - this.blinkStart) / 0.17;
      if (p >= 1) {
        this.blinkStart = -1;
        if (this.doubleBlink) {
          this.doubleBlink = false;
          this.nextBlink = t + rnd(3, 7);
        } else if (rand() < 0.2) {
          this.doubleBlink = true;
          this.nextBlink = t + 0.09;
        } else this.nextBlink = t + rnd(3, 7);
      } else lid = 1 - Math.sin(Math.PI * p) * 0.92;
    }

    // gaze
    let vx = 0;
    let vy = 0;
    if (this.look) {
      const dx = this.look.x - d.faceX - this.ox;
      const dy = this.look.y - d.eyeY - this.oy;
      const len = Math.hypot(dx, dy) || 1;
      const m = Math.min(1, len / (d.w * 1.6));
      vx = (dx / len) * m;
      vy = (dy / len) * m;
    } else {
      if (t >= this.nextGlance) {
        const a = rand() * Math.PI * 2;
        this.glance = { x: Math.cos(a) * 0.8, y: Math.sin(a) * 0.55 };
        this.glanceEnd = t + rnd(0.7, 1.7);
        this.nextGlance = t + rnd(3.5, 7);
      }
      if (t < this.glanceEnd) {
        vx = this.glance.x;
        vy = this.glance.y;
      }
      const bias = this.eyeBias();
      if (bias) {
        vx = bias.x + vx * 0.15;
        vy = bias.y + vy * 0.15;
      }
    }
    const ke = 1 - Math.exp(-dt * 9);
    this.eye.x += (vx - this.eye.x) * ke;
    this.eye.y += (vy - this.eye.y) * ke;
    this.writeEyes(lid);

    // body: breathe + squash spring + hop + mood lean
    const b = Math.sin(((t + this.phase) * Math.PI * 2) / 4.2);
    let sy = 1 + 0.015 * b;
    let sx = 1 - 0.008 * b;
    const acc = -300 * this.sq - 13 * this.sqV;
    this.sqV += acc * dt;
    this.sq += this.sqV * dt;
    sy += this.sq;
    sx -= this.sq * 0.55;
    if (this.mood === 'sad') sy -= 0.025;
    let y = 0;
    if (this.mood === 'cheer' && this.hopStart < 0 && t >= this.nextHop) {
      this.hop(5);
      this.nextHop = t + rnd(1.2, 1.6);
    }
    if (this.hopStart >= 0 && t >= this.hopStart) {
      const p = (t - this.hopStart) / this.hopDur;
      if (p >= 1) {
        this.hopStart = -1;
        this.sqV -= 1.6;
      } else y = -Math.sin(Math.PI * p) * this.hopH;
    }
    if (this.mood === 'sleepy') y += 0.4 * Math.sin((t * Math.PI * 2) / 3.5);
    this.moodRot += (this.moodPose(t) - this.moodRot) * (1 - Math.exp(-dt * 6));
    this.pose = { y, rot: this.moodRot + this.leanDeg, sx: Math.max(0.6, sx), sy: Math.max(0.6, sy) };
    this.writeBody();

    // arms
    const [al, ar] = this.armTargets(t, booped);
    const ka = 1 - Math.exp(-dt * 12);
    this.arm = [this.arm[0] + (al - this.arm[0]) * ka, this.arm[1] + (ar - this.arm[1]) * ka];
    this.writeArms();

    // extras
    const zp = (t * 0.45) % 1;
    this.attr('zzFloat', 'transform', `translate(${f3(zp * 2 * (d.sign || 1) * -1)} ${f3(-zp * d.w * 0.18)})`);
    this.attr('zzFloat', 'opacity', String(f3(Math.sin(Math.PI * zp))));
    const hb = Math.sin(t * 2.4);
    this.attr('heartFloat', 'transform', `translate(0 ${f3(hb * 1.2)})`);
  }

  /** Apply the rest pose for the current mood instantly (reduced motion). */
  renderStill(): void {
    const d = this.d;
    this.cur = moodLayers(this.mood, this.stillBooped, this.blush);
    this.writeLayers(this.cur);
    const bias = this.eyeBias() ?? { x: 0, y: 0 };
    if (this.look) {
      const dx = this.look.x - d.faceX - this.ox;
      const dy = this.look.y - d.eyeY - this.oy;
      const len = Math.hypot(dx, dy) || 1;
      const m = Math.min(1, len / (d.w * 1.6));
      this.eye = { x: (dx / len) * m, y: (dy / len) * m };
    } else this.eye = { ...bias };
    this.writeEyes(1);
    const s = d.sign || 1;
    const rot = (this.mood === 'sad' ? 3.2 * s : this.mood === 'thinking' ? -2 * s : 0) + this.leanDeg;
    this.moodRot = rot - this.leanDeg;
    this.pose = { y: 0, rot, sx: 1, sy: this.mood === 'sad' ? 0.975 : 1 };
    this.writeBody();
    this.arm = this.armTargets(0, this.stillBooped);
    this.writeArms();
    this.attr('zzFloat', 'opacity', '1');
  }
}

/* ───────────────────────── hooks ───────────────────────── */

function subscribeMotionAttr(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
  return () => mo.disconnect();
}
function readMotionAttr() {
  const v = document.documentElement.getAttribute('data-motion');
  return v === 'reduce' || v === 'reduced';
}

/** true under OS reduced motion or the in-app override (`<html data-motion="reduce">`). */
export function useStill(): boolean {
  const os = useReducedMotion();
  const attr = useSyncExternalStore(subscribeMotionAttr, readMotionAttr, () => false);
  return Boolean(os) || attr;
}

/** Non-hook check for imperative code. */
export function isStillNow(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return readMotionAttr() || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * One rAF for an element: runs only while `active`, the element is on screen and the tab is visible.
 * `tick(t, dt)` gets seconds since the loop first started (monotonic across pauses).
 */
export function useFrameLoop(ref: RefObject<Element | null>, active: boolean, tick: (t: number, dt: number) => void): void {
  const tickRef = useRef(tick);
  useEffect(() => {
    tickRef.current = tick;
  });
  useEffect(() => {
    if (!active) return;
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    let visible = true;
    let last = 0;
    let t = 0;
    const loop = (now: number) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      t += dt;
      tickRef.current(t, dt);
      raf = requestAnimationFrame(loop);
    };
    const sync = () => {
      const run = visible && !document.hidden;
      if (run && !raf) {
        last = 0;
        raf = requestAnimationFrame(loop);
      } else if (!run && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((entries) => {
          visible = entries[entries.length - 1].isIntersecting;
          sync();
        })
      : null;
    io?.observe(el);
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      io?.disconnect();
      document.removeEventListener('visibilitychange', sync);
      cancelAnimationFrame(raf);
      raf = 0;
    };
  }, [active, ref]);
}

/** Convert a viewport point to an SVG's user space. */
export function toSvgPoint(svg: SVGSVGElement, clientX: number, clientY: number): { x: number; y: number } | null {
  const m = svg.getScreenCTM();
  if (!m) return null;
  const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
  return { x: p.x, y: p.y };
}

/** Eyes follow the finger/pointer anywhere on the page while active; free glances after 2.5s idle. */
export function usePointerLook(ref: RefObject<SVGSVGElement | null>, active: boolean, rigs: readonly CanRig[], onLook?: () => void): void {
  const onLookRef = useRef(onLook);
  useEffect(() => {
    onLookRef.current = onLook;
  });
  useEffect(() => {
    if (!active) return;
    const svg = ref.current;
    if (!svg) return;
    let idle: ReturnType<typeof setTimeout> | undefined;
    let pending: PointerEvent | null = null;
    let raf = 0;
    const flush = () => {
      raf = 0;
      if (!pending) return;
      const p = toSvgPoint(svg, pending.clientX, pending.clientY);
      pending = null;
      if (!p) return;
      rigs.forEach((r) => r.lookAt(p));
      onLookRef.current?.();
      clearTimeout(idle);
      idle = setTimeout(() => {
        rigs.forEach((r) => r.lookAt(null));
        onLookRef.current?.();
      }, 2500);
    };
    const on = (e: PointerEvent) => {
      pending = e;
      if (!raf) raf = requestAnimationFrame(flush);
    };
    window.addEventListener('pointermove', on, { passive: true });
    window.addEventListener('pointerdown', on, { passive: true });
    return () => {
      window.removeEventListener('pointermove', on);
      window.removeEventListener('pointerdown', on);
      cancelAnimationFrame(raf);
      clearTimeout(idle);
      rigs.forEach((r) => r.lookAt(null));
    };
  }, [active, ref, rigs]);
}
