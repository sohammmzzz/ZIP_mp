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
 * Geometry mirrors src/components/brand/Can.tsx + Logo.tsx (viewBox 0 0 120 72).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const C = {
  bg: '#FBF7F2',
  surface: '#FFFFFF',
  surface2: '#F6F0E9',
  ink: '#2A2430',
  you: '#E2725B',
  them: '#7C8CE0',
};

const KNOT =
  'M0 3.6 C-1.2 2.6 -5.2 -0.2 -5.2 -3 C-5.2 -5.3 -3.3 -6.6 -1.6 -6.1 C-0.8 -5.9 -0.2 -5.3 0 -4.6 C0.2 -5.3 0.8 -5.9 1.6 -6.1 C3.3 -6.6 5.2 -5.3 5.2 -3 C5.2 -0.2 1.2 2.6 0 3.6 Z';

function can(cx, top, w, h, tone, { stroke = 2, face = true, mono = false } = {}) {
  const r = w / 2;
  const ry = w * 0.135;
  const x0 = cx - r;
  const x1 = cx + r;
  const rimY = top + ry;
  const bottom = top + h;
  const bandTop = top + h * 0.56;
  const bandBot = top + h * 0.82;
  const eyeY = top + h * 0.33;
  const eyeDx = w * 0.17;
  const ink = mono ? '#000' : C.ink;
  const body = `M${x0} ${rimY} V${bottom - ry} A${r} ${ry} 0 0 0 ${x1} ${bottom - ry} V${rimY}`;
  const fill = mono ? 'none' : C.surface;
  let s = `<path d="${body}" fill="${fill}" stroke="${ink}" stroke-width="${stroke}" stroke-linejoin="round"/>`;
  s += `<path d="M${x0} ${bandTop} A${r} ${ry} 0 0 0 ${x1} ${bandTop} V${bandBot} A${r} ${ry} 0 0 1 ${x0} ${bandBot} Z" fill="${mono ? '#000' : tone}" ${mono ? 'opacity="0.55"' : 'opacity="0.92"'}/>`;
  s += `<path d="${body}" fill="none" stroke="${ink}" stroke-width="${stroke}" stroke-linejoin="round"/>`;
  s += `<ellipse cx="${cx}" cy="${rimY}" rx="${r}" ry="${ry}" fill="${mono ? 'none' : C.surface2}" stroke="${ink}" stroke-width="${stroke}"/>`;
  if (face) {
    s += `<circle cx="${cx - eyeDx}" cy="${eyeY}" r="${w * 0.055}" fill="${ink}"/>`;
    s += `<circle cx="${cx + eyeDx}" cy="${eyeY}" r="${w * 0.055}" fill="${ink}"/>`;
    s += `<path d="M${cx - w * 0.06} ${eyeY + w * 0.09} q${w * 0.06} ${w * 0.055} ${w * 0.12} 0" fill="none" stroke="${ink}" stroke-width="${stroke * 0.55}" stroke-linecap="round"/>`;
    if (!mono) {
      s += `<ellipse cx="${cx - eyeDx - w * 0.1}" cy="${eyeY + w * 0.1}" rx="${w * 0.08}" ry="${w * 0.045}" fill="${tone}" opacity="0.45"/>`;
      s += `<ellipse cx="${cx + eyeDx + w * 0.1}" cy="${eyeY + w * 0.1}" rx="${w * 0.08}" ry="${w * 0.045}" fill="${tone}" opacity="0.45"/>`;
    }
  }
  return s;
}

/** The mark in its own 120×72 coordinate space. */
function mark({ mono = false, face = true } = {}) {
  const ink = mono ? '#000' : C.ink;
  let s = `<path d="M37 45 C50 55 70 55 83 45" fill="none" stroke="${ink}" stroke-width="1.8" stroke-linecap="round"/>`;
  s += `<g transform="translate(60 51.6) scale(0.82)"><path d="${KNOT}" fill="${mono ? 'none' : C.bg}" stroke="${mono ? '#000' : C.you}" stroke-width="2.2" stroke-linejoin="round"/></g>`;
  s += can(24, 24, 26, 32, C.you, { face, mono });
  s += can(96, 24, 26, 32, C.them, { face, mono });
  return s;
}

// Mark content bbox (approx) in mark space: x 11..109, y 22..57 → centre (60, 40).
function placed(size, contentWidth, opts) {
  const s = contentWidth / 98;
  const tx = size / 2 - 60 * s;
  const ty = size / 2 - 40 * s;
  return `<g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${s.toFixed(4)})">${mark(opts)}</g>`;
}

function iconSvg({ size = 512, rounded = true, contentRatio = 0.76, mono = false, transparent = false } = {}) {
  const r = rounded ? size * 0.225 : 0;
  const bg = transparent ? '' : `<rect width="${size}" height="${size}" rx="${r}" fill="${C.bg}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${bg}${placed(size, size * contentRatio, { mono })}</svg>`;
}

function splashSvg(w, h) {
  const markW = Math.round(Math.min(w, h) * 0.3);
  const s = markW / 98;
  const tx = w / 2 - 60 * s;
  const ty = h / 2 - 40 * s - h * 0.04;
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
