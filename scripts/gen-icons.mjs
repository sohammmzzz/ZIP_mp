#!/usr/bin/env node
/**
 * Generates tincan's app icons and iOS splash screens from one SVG master (PLAN §8.6).
 *   node scripts/gen-icons.mjs
 *
 * Outputs:
 *   src/app/icon.svg              favicon (Next serves it automatically)
 *   src/app/apple-icon.png        180×180, opaque
 *   public/icons/icon.svg         master
 *   public/icons/192.png, 512.png
 *   public/icons/maskable-512.png logo inside the central 80% safe zone, full-bleed paper
 *   public/icons/mono.svg         monochrome (alpha-only) for themed icons
 *   public/splash/{w}x{h}.png     iOS apple-touch-startup-image (paper + centred mark)
 *
 * Geometry mirrors src/components/brand/Can.tsx (canDims / CanArt / CanFace) + Logo.tsx (viewBox 0 0 120 72).
 * Palette: "oat & blush" light tokens from globals.css.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const C = {
  bg: '#f6eee4',
  surface: '#fffaf4',
  ink: '#3a2a2e',
  you: '#e37f97',
  them: '#6e9e95',
  latte: '#a77b67',
  tin: '#d9cdc4',
  tinShade: '#b9aaa0',
  lo: '#3a2a2e', // rgb(var(--scrim)) in light
  hi: '#ffffff',
};

const KNOT =
  'M0 3.6 C-1.2 2.6 -5.2 -0.2 -5.2 -3 C-5.2 -5.3 -3.3 -6.6 -1.6 -6.1 C-0.8 -5.9 -0.2 -5.3 0 -4.6 C0.2 -5.3 0.8 -5.9 1.6 -6.1 C3.3 -6.6 5.2 -5.3 5.2 -3 C5.2 -0.2 1.2 2.6 0 3.6 Z';

const n2 = (v) => Math.round(v * 100) / 100;

/** Mirrors canDims() in src/components/brand/Can.tsx. */
function dims(cx, top, w, h, facing) {
  const sign = facing === 'right' ? 1 : facing === 'left' ? -1 : 0;
  const side = sign || 1;
  const r = w / 2;
  const ry = w * 0.13;
  const eyeY = top + h * 0.37;
  return {
    cx, top, w, h, sign, r, ry,
    x0: cx - r, x1: cx + r, rimY: top + ry, bottom: top + h,
    bandTop: top + h * 0.62, bandBot: top + h * 0.86,
    faceX: cx + sign * w * 0.06, eyeY, eyeDx: w * 0.165, eyeR: w * 0.062, mouthY: eyeY + w * 0.15,
    hole: { x: cx + side * r * 0.74, y: top + h * 0.56 },
    seamX: cx - side * r * 0.74,
  };
}

function leanPoint(d, p, lean) {
  const a = (lean * Math.PI) / 180;
  const px = p.x - d.cx;
  const py = p.y - d.bottom;
  return { x: d.cx + px * Math.cos(a) - py * Math.sin(a), y: d.bottom + px * Math.sin(a) + py * Math.cos(a) };
}

let gradSeq = 0;

/** Mirrors <Can> (CanArt + CanFace). */
function can(cx, top, w, h, tone, { stroke = 2, face = true, mono = false, facing = 'front', lean = 0 } = {}) {
  const d = dims(cx, top, w, h, facing);
  const { r, ry, x0, x1, rimY, bottom, bandTop, bandBot, seamX } = d;
  const ink = mono ? '#000' : C.ink;
  const body = `M${n2(x0)} ${n2(rimY)} V${n2(bottom - ry)} A${n2(r)} ${n2(ry)} 0 0 0 ${n2(x1)} ${n2(bottom - ry)} V${n2(rimY)}`;
  const band = `M${n2(x0)} ${n2(bandTop)} A${n2(r)} ${n2(ry)} 0 0 0 ${n2(x1)} ${n2(bandTop)} V${n2(bandBot)} A${n2(r)} ${n2(ry)} 0 0 1 ${n2(x0)} ${n2(bandBot)} Z`;
  const rib = (y) => `M${n2(x0)} ${n2(y)} A${n2(r)} ${n2(ry)} 0 0 0 ${n2(x1)} ${n2(y)}`;
  const R = r * 1.045;
  const Ry = ry * 1.1;
  let s = '';
  if (mono) {
    s += `<path d="${body} Z" fill="#000" opacity="0.18"/>`;
    s += `<path d="${band}" fill="#000" opacity="0.55"/>`;
    s += `<path d="${body}" fill="none" stroke="${ink}" stroke-width="${stroke}" stroke-linejoin="round"/>`;
    s += `<ellipse cx="${n2(cx)}" cy="${n2(rimY)}" rx="${n2(R)}" ry="${n2(Ry)}" fill="none" stroke="${ink}" stroke-width="${stroke}"/>`;
  } else {
    const id = `g${gradSeq++}`;
    const hair = Math.max(0.5, w * 0.022);
    const stops = [
      [0, C.lo, 0.3],
      [0.1, C.lo, 0.08],
      [0.2, C.hi, 0],
      [0.27, C.hi, 0.62],
      [0.34, C.hi, 0],
      [0.6, C.lo, 0],
      [0.86, C.lo, 0.16],
      [1, C.lo, 0.34],
    ]
      .map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`)
      .join('');
    s += `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0">${stops}</linearGradient></defs>`;
    s += `<path d="${body} Z" fill="${C.tin}"/>`;
    s += `<path d="${band}" fill="${tone}"/>`;
    const rib1 = rimY + ry + w * 0.06;
    const rib2 = bottom - ry - w * 0.09;
    s += `<path d="${rib(bandTop + (bandBot - bandTop) * 0.3)}" fill="none" stroke="${C.hi}" stroke-opacity="0.5" stroke-width="${n2(hair)}"/>`;
    for (const y of [rib1, rib2]) {
      s += `<path d="${rib(y)}" fill="none" stroke="${C.lo}" stroke-opacity="0.26" stroke-width="${n2(w * 0.028)}"/>`;
      s += `<path d="${rib(y + w * 0.032)}" fill="none" stroke="${C.hi}" stroke-opacity="0.55" stroke-width="${n2(hair)}"/>`;
    }
    const u = (seamX - cx) / r;
    const k = Math.sqrt(1 - u * u);
    s += `<path d="M${n2(seamX)} ${n2(rimY + ry * k + ry * 0.15)} V${n2(bottom - ry + ry * k - ry * 0.2)}" stroke="${C.lo}" stroke-opacity="0.24" stroke-width="${n2(hair)}"/>`;
    s += `<path d="${body} Z" fill="url(#${id})"/>`;
    if (d.sign) {
      s += `<ellipse cx="${n2(d.hole.x)}" cy="${n2(d.hole.y)}" rx="${n2(w * 0.05)}" ry="${n2(w * 0.062)}" fill="${C.hi}" opacity="0.7"/>`;
      s += `<ellipse cx="${n2(d.hole.x + d.sign * w * 0.008)}" cy="${n2(d.hole.y + w * 0.006)}" rx="${n2(w * 0.036)}" ry="${n2(w * 0.048)}" fill="${C.lo}"/>`;
    }
    s += `<path d="${body}" fill="none" stroke="${ink}" stroke-width="${stroke}" stroke-linejoin="round"/>`;
    s += `<ellipse cx="${n2(cx)}" cy="${n2(rimY)}" rx="${n2(R)}" ry="${n2(Ry)}" fill="${C.tin}" stroke="${ink}" stroke-width="${stroke}"/>`;
    s += `<ellipse cx="${n2(cx)}" cy="${n2(rimY + ry * 0.1)}" rx="${n2(r * 0.8)}" ry="${n2(ry * 0.62)}" fill="${C.tinShade}"/>`;
    const hiR = R * 0.93;
    const hiRy = Ry * 0.78;
    s += `<path d="M${n2(cx - hiR * 0.8)} ${n2(rimY + hiRy * 0.6)} A${n2(hiR)} ${n2(hiRy)} 0 0 0 ${n2(cx + hiR * 0.3)} ${n2(rimY + hiRy * 0.954)}" fill="none" stroke="${C.hi}" stroke-opacity="0.8" stroke-width="${n2(Math.max(0.6, w * 0.03))}" stroke-linecap="round"/>`;
  }
  if (face) {
    const { faceX, eyeY, eyeDx, eyeR, mouthY, sign } = d;
    const glance = sign * eyeR * 0.3;
    const eyeFill = mono ? '#000' : C.lo;
    if (!mono) {
      for (const kk of [-1, 1]) {
        s += `<ellipse cx="${n2(faceX + kk * (eyeDx + w * 0.1))}" cy="${n2(eyeY + w * 0.1)}" rx="${n2(w * 0.078)}" ry="${n2(w * 0.044)}" fill="${tone}" opacity="0.55"/>`;
      }
    }
    for (const kk of [-1, 1]) {
      const ex = faceX + kk * eyeDx + glance;
      s += `<circle cx="${n2(ex)}" cy="${n2(eyeY)}" r="${n2(eyeR)}" fill="${eyeFill}"/>`;
      if (!mono) s += `<circle cx="${n2(ex - eyeR * 0.32 + glance * 0.3)}" cy="${n2(eyeY - eyeR * 0.36)}" r="${n2(eyeR * 0.36)}" fill="${C.hi}"/>`;
    }
    s += `<path d="M${n2(faceX - w * 0.06)} ${n2(mouthY)} Q${n2(faceX)} ${n2(mouthY + w * 0.065)} ${n2(faceX + w * 0.06)} ${n2(mouthY)}" fill="none" stroke="${eyeFill}" stroke-width="${n2(Math.max(stroke * 0.55, w * 0.034))}" stroke-linecap="round"/>`;
  }
  return lean ? `<g transform="rotate(${lean} ${cx} ${d.bottom})">${s}</g>` : s;
}

/** The mark in its own 120×72 coordinate space. Mirrors LogoMark in Logo.tsx. */
function mark({ mono = false, face = true } = {}) {
  const W = 26;
  const H = 32;
  const TOP = 24;
  const LEAN = 3;
  const you = dims(24, TOP, W, H, 'right');
  const them = dims(96, TOP, W, H, 'left');
  const A = leanPoint(you, you.hole, LEAN);
  const B = leanPoint(them, them.hole, -LEAN);
  const mid = { x: 60, y: Math.max(A.y, B.y) + 6.5 };
  const c = { x: 2 * mid.x - (A.x + B.x) / 2, y: 2 * mid.y - (A.y + B.y) / 2 };
  let s = '';
  if (!mono) {
    s += `<ellipse cx="24" cy="57" rx="13.5" ry="2.2" fill="${C.lo}" opacity="0.12"/>`;
    s += `<ellipse cx="96" cy="57" rx="13.5" ry="2.2" fill="${C.lo}" opacity="0.12"/>`;
  }
  s += can(24, TOP, W, H, C.you, { face, mono, facing: 'right', lean: LEAN });
  s += can(96, TOP, W, H, C.them, { face, mono, facing: 'left', lean: -LEAN });
  s += `<path d="M${n2(A.x)} ${n2(A.y)} Q${n2(c.x)} ${n2(c.y)} ${n2(B.x)} ${n2(B.y)}" fill="none" stroke="${mono ? '#000' : C.latte}" stroke-width="1.8" stroke-linecap="round"/>`;
  s += `<g transform="translate(60 ${n2(mid.y)}) scale(0.82)"><path d="${KNOT}" fill="${mono ? 'none' : C.bg}" stroke="${mono ? '#000' : C.you}" stroke-width="2.2" stroke-linejoin="round"/></g>`;
  return s;
}

// Mark content bbox (approx) in mark space: x 10..110, y 22..59 → centre (60, 40.5).
function placed(size, contentWidth, opts) {
  const s = contentWidth / 100;
  const tx = size / 2 - 60 * s;
  const ty = size / 2 - 40.5 * s;
  return `<g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${s.toFixed(4)})">${mark(opts)}</g>`;
}

function iconSvg({ size = 512, rounded = true, contentRatio = 0.76, mono = false, transparent = false } = {}) {
  const r = rounded ? size * 0.225 : 0;
  const bg = transparent ? '' : `<rect width="${size}" height="${size}" rx="${r}" fill="${C.bg}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${bg}${placed(size, size * contentRatio, { mono })}</svg>`;
}

function splashSvg(w, h) {
  const markW = Math.round(Math.min(w, h) * 0.3);
  const s = markW / 100;
  const tx = w / 2 - 60 * s;
  const ty = h / 2 - 40.5 * s - h * 0.04;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${C.bg}"/><g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${s.toFixed(4)})">${mark()}</g></svg>`;
}

function out(rel, data) {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, data);
  console.log('  wrote', rel);
}

async function png(svg, rel, size) {
  const buf = await sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();
  out(rel, buf);
}

async function main() {
  console.log('tincan icons');
  const master = iconSvg({ size: 512 });
  out('public/icons/icon.svg', master);
  out('src/app/icon.svg', master);
  out('public/icons/mono.svg', iconSvg({ size: 512, mono: true, transparent: true, contentRatio: 0.8 }));

  await png(master, 'public/icons/192.png', 192);
  await png(master, 'public/icons/512.png', 512);
  // Maskable: full-bleed paper, mark within the central 80% circle.
  await png(iconSvg({ size: 512, rounded: false, contentRatio: 0.62 }), 'public/icons/maskable-512.png', 512);
  // Apple: opaque square (iOS rounds it), slightly larger mark.
  const apple = iconSvg({ size: 180, rounded: false, contentRatio: 0.74 });
  const appleBuf = await sharp(Buffer.from(apple), { density: 300 }).resize(180, 180).flatten({ background: C.bg }).png().toBuffer();
  out('src/app/apple-icon.png', appleBuf);

  // iOS splash screens (portrait), sizes in device pixels. Keep in sync with layout.tsx.
  const splash = [
    [1290, 2796], [1179, 2556], [1170, 2532], [1284, 2778], [1125, 2436],
    [828, 1792], [750, 1334], [1640, 2360], [2048, 2732],
  ];
  for (const [w, h] of splash) {
    const buf = await sharp(Buffer.from(splashSvg(w, h))).png({ compressionLevel: 9 }).toBuffer();
    out(`public/splash/${w}x${h}.png`, buf);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
