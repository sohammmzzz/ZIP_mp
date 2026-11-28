import { useId, type SVGProps } from 'react';

/**
 * The tincan can: a small, realistic tin can drawn with the app's colour tokens (dark mode for free).
 * Shared drawing code for the static logo (`Can`, `LogoMark`) and the animated characters
 * (`CanFigure` in CanBuddy.tsx). Geometry is derived once in `canDims` so faces, arms, the string
 * hole and the rig all agree. `scripts/gen-icons.mjs` mirrors this geometry for the PNG icons.
 *
 * Anatomy: rolled top rim (double ellipse + recessed lid), metal body with vertical shading and a soft
 * specular stripe, two pressed ribs, a vertical seam, a coloured label band with a printed stripe,
 * a punched string hole on the facing side (about mid-height, near the edge), and a bottom bead.
 */

export type CanFacing = 'left' | 'right' | 'front';

export interface CanDims {
  cx: number;
  top: number;
  w: number;
  h: number;
  /** +1 faces right, -1 faces left, 0 faces the viewer. */
  sign: 1 | -1 | 0;
  r: number;
  ry: number;
  x0: number;
  x1: number;
  rimY: number;
  bottom: number;
  bandTop: number;
  bandBot: number;
  faceX: number;
  eyeY: number;
  eyeDx: number;
  eyeR: number;
  mouthY: number;
  /** Where the string enters (facing side, ~56% down, near the edge). */
  hole: { x: number; y: number };
  seamX: number;
  shoulderY: number;
}

export function canDims(cx: number, top: number, w: number, h: number, facing: CanFacing = 'front'): CanDims {
  const sign = facing === 'right' ? 1 : facing === 'left' ? -1 : 0;
  const side = sign || 1;
  const r = w / 2;
  const ry = w * 0.13;
  const eyeY = top + h * 0.37;
  return {
    cx,
    top,
    w,
    h,
    sign,
    r,
    ry,
    x0: cx - r,
    x1: cx + r,
    rimY: top + ry,
    bottom: top + h,
    bandTop: top + h * 0.62,
    bandBot: top + h * 0.86,
    faceX: cx + sign * w * 0.06,
    eyeY,
    eyeDx: w * 0.165,
    eyeR: w * 0.062,
    mouthY: eyeY + w * 0.15,
    hole: { x: cx + side * r * 0.74, y: top + h * 0.56 },
    seamX: cx - side * r * 0.74,
    shoulderY: top + h * 0.52,
  };
}

/** A point on the can after leaning it `lean` degrees around its bottom centre. */
export function leanPoint(d: CanDims, p: { x: number; y: number }, lean: number): { x: number; y: number } {
  if (!lean) return p;
  const a = (lean * Math.PI) / 180;
  const px = p.x - d.cx;
  const py = p.y - d.bottom;
  return { x: d.cx + px * Math.cos(a) - py * Math.sin(a), y: d.bottom + px * Math.sin(a) + py * Math.cos(a) };
}

const n2 = (v: number) => Math.round(v * 100) / 100;

/** y on the front of an ellipse (centre cx, cy, radii r, ry) at x. */
function frontY(d: CanDims, cy: number, x: number) {
  const u = (x - d.cx) / d.r;
  return cy + d.ry * Math.sqrt(Math.max(0, 1 - u * u));
}

export interface CanArtProps {
  d: CanDims;
  tone: string;
  /** Unique id for the shading gradient (from useId). */
  gradId: string;
  stroke: number;
  /** Ribs, seam, label stripe. Off at tiny sizes. */
  detail?: boolean;
  /** Draw the punched string hole (facing side). */
  hole?: boolean;
}

/** The can body, without a face. All coordinates in the parent's space. */
export function CanArt({ d, tone, gradId, stroke, detail = true, hole = true }: CanArtProps) {
  const { cx, w, r, ry, x0, x1, rimY, bottom, bandTop, bandBot, seamX } = d;
  const body = `M${n2(x0)} ${n2(rimY)} V${n2(bottom - ry)} A${n2(r)} ${n2(ry)} 0 0 0 ${n2(x1)} ${n2(bottom - ry)} V${n2(rimY)}`;
  const band = `M${n2(x0)} ${n2(bandTop)} A${n2(r)} ${n2(ry)} 0 0 0 ${n2(x1)} ${n2(bandTop)} V${n2(bandBot)} A${n2(r)} ${n2(ry)} 0 0 1 ${n2(x0)} ${n2(bandBot)} Z`;
  const rib = (y: number) => `M${n2(x0)} ${n2(y)} A${n2(r)} ${n2(ry)} 0 0 0 ${n2(x1)} ${n2(y)}`;
  const rib1 = rimY + ry + w * 0.06;
  const rib2 = bottom - ry - w * 0.09;
  const stripe = bandTop + (bandBot - bandTop) * 0.3;
  const R = r * 1.045;
  const Ry = ry * 1.1;
  // rim highlight: front arc of the rolled lip, from 143° to 72°
  const hiR = R * 0.93;
  const hiRy = Ry * 0.78;
  const hiA = { x: cx - hiR * 0.8, y: rimY + hiRy * 0.6 };
  const hiB = { x: cx + hiR * 0.3, y: rimY + hiRy * 0.954 };
  const seamTop = frontY(d, rimY, seamX) + ry * 0.15;
  const seamBot = frontY(d, bottom - ry, seamX) - ry * 0.2;
  const hairline = Math.max(0.5, w * 0.022);
  return (
    <>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" style={{ stopColor: 'var(--can-lo)', stopOpacity: 0.3 }} />
          <stop offset="0.1" style={{ stopColor: 'var(--can-lo)', stopOpacity: 0.08 }} />
          <stop offset="0.2" style={{ stopColor: 'var(--can-hi)', stopOpacity: 0 }} />
          <stop offset="0.27" style={{ stopColor: 'var(--can-hi)', stopOpacity: 0.62 }} />
          <stop offset="0.34" style={{ stopColor: 'var(--can-hi)', stopOpacity: 0 }} />
          <stop offset="0.6" style={{ stopColor: 'var(--can-lo)', stopOpacity: 0 }} />
          <stop offset="0.86" style={{ stopColor: 'var(--can-lo)', stopOpacity: 0.16 }} />
          <stop offset="1" style={{ stopColor: 'var(--can-lo)', stopOpacity: 0.34 }} />
        </linearGradient>
      </defs>
      {/* metal */}
      <path d={`${body} Z`} fill="var(--tin)" />
      {/* label */}
      <path d={band} fill={tone} />
      {detail && (
        <>
          <path d={rib(stripe)} fill="none" stroke="var(--can-hi)" strokeOpacity={0.5} strokeWidth={hairline} />
          <path d={rib(bandTop)} fill="none" stroke="var(--can-lo)" strokeOpacity={0.22} strokeWidth={hairline} />
          <path d={rib(bandBot)} fill="none" stroke="var(--can-lo)" strokeOpacity={0.22} strokeWidth={hairline} />
          {/* pressed ribs: a shadow line with a highlight under it */}
          <path d={rib(rib1)} fill="none" stroke="var(--can-lo)" strokeOpacity={0.26} strokeWidth={w * 0.028} />
          <path d={rib(rib1 + w * 0.032)} fill="none" stroke="var(--can-hi)" strokeOpacity={0.55} strokeWidth={hairline} />
          <path d={rib(rib2)} fill="none" stroke="var(--can-lo)" strokeOpacity={0.26} strokeWidth={w * 0.028} />
          <path d={rib(rib2 + w * 0.032)} fill="none" stroke="var(--can-hi)" strokeOpacity={0.5} strokeWidth={hairline} />
          {/* seam */}
          <path d={`M${n2(seamX)} ${n2(seamTop)} V${n2(seamBot)}`} stroke="var(--can-lo)" strokeOpacity={0.24} strokeWidth={hairline} />
          <path d={`M${n2(seamX + w * 0.025)} ${n2(seamTop)} V${n2(seamBot)}`} stroke="var(--can-hi)" strokeOpacity={0.35} strokeWidth={hairline * 0.8} />
        </>
      )}
      {/* light: vertical shading + specular stripe over metal and label */}
      <path d={`${body} Z`} fill={`url(#${gradId})`} />
      {hole && d.sign !== 0 && (
        <>
          <ellipse cx={n2(d.hole.x)} cy={n2(d.hole.y)} rx={n2(w * 0.05)} ry={n2(w * 0.062)} fill="var(--can-hi)" opacity={0.7} />
          <ellipse cx={n2(d.hole.x + d.sign * w * 0.008)} cy={n2(d.hole.y + w * 0.006)} rx={n2(w * 0.036)} ry={n2(w * 0.048)} fill="var(--can-eye)" />
        </>
      )}
      {/* outline */}
      <path d={body} fill="none" stroke="var(--ink)" strokeWidth={stroke} strokeLinejoin="round" />
      {/* rolled top rim + recessed lid */}
      <ellipse cx={n2(cx)} cy={n2(rimY)} rx={n2(R)} ry={n2(Ry)} fill="var(--tin)" stroke="var(--ink)" strokeWidth={stroke} />
      <ellipse cx={n2(cx)} cy={n2(rimY + ry * 0.1)} rx={n2(r * 0.8)} ry={n2(ry * 0.62)} fill="var(--tin-shade)" />
      {detail && (
        <>
          <ellipse cx={n2(cx)} cy={n2(rimY + ry * 0.1)} rx={n2(r * 0.8)} ry={n2(ry * 0.62)} fill="none" stroke="var(--can-lo)" strokeOpacity={0.25} strokeWidth={hairline} />
          <path
            d={`M${n2(hiA.x)} ${n2(hiA.y)} A${n2(hiR)} ${n2(hiRy)} 0 0 0 ${n2(hiB.x)} ${n2(hiB.y)}`}
            fill="none"
            stroke="var(--can-hi)"
            strokeOpacity={0.8}
            strokeWidth={Math.max(0.6, w * 0.03)}
            strokeLinecap="round"
          />
        </>
      )}
    </>
  );
}

/** The resting face (static logo). The rig in CanBuddy draws its own, animated layers. */
export function CanFace({ d, tone, stroke }: { d: CanDims; tone: string; stroke: number }) {
  const { faceX, eyeY, eyeDx, eyeR, mouthY, w, sign } = d;
  const glance = sign * eyeR * 0.3;
  const lw = Math.max(stroke * 0.55, w * 0.034);
  return (
    <g>
      <ellipse cx={n2(faceX - eyeDx - w * 0.1)} cy={n2(eyeY + w * 0.1)} rx={n2(w * 0.078)} ry={n2(w * 0.044)} fill={tone} opacity={0.55} />
      <ellipse cx={n2(faceX + eyeDx + w * 0.1)} cy={n2(eyeY + w * 0.1)} rx={n2(w * 0.078)} ry={n2(w * 0.044)} fill={tone} opacity={0.55} />
      {[-1, 1].map((k) => {
        const ex = faceX + k * eyeDx + glance;
        return (
          <g key={k}>
            <circle cx={n2(ex)} cy={n2(eyeY)} r={n2(eyeR)} fill="var(--can-eye)" />
            <circle cx={n2(ex - eyeR * 0.32 + glance * 0.3)} cy={n2(eyeY - eyeR * 0.36)} r={n2(eyeR * 0.36)} fill="var(--can-hi)" />
          </g>
        );
      })}
      <path
        d={`M${n2(faceX - w * 0.06)} ${n2(mouthY)} Q${n2(faceX)} ${n2(mouthY + w * 0.065)} ${n2(faceX + w * 0.06)} ${n2(mouthY)}`}
        fill="none"
        stroke="var(--can-eye)"
        strokeWidth={n2(lw)}
        strokeLinecap="round"
      />
    </g>
  );
}

/** Sanitised useId for use inside url(#…). */
export function useSvgId(prefix: string): string {
  return prefix + useId().replace(/[^a-zA-Z0-9_-]/g, '');
}

export interface CanProps extends Omit<SVGProps<SVGGElement>, 'stroke'> {
  /** Centre x of the can. */
  cx: number;
  /** Top of the rim. */
  top: number;
  w?: number;
  h?: number;
  /** Label band colour (CSS colour or var). */
  tone?: string;
  /** Draw the little face (eyes, blush, smile). */
  face?: boolean;
  stroke?: number;
  /** Which way the can looks; 'left'/'right' shifts the face and punches the string hole on that side. */
  facing?: CanFacing;
  /** Lean in degrees around the bottom centre (positive = top toward the right). */
  lean?: number;
  /** Show ribs/seam/stripe (default: when w >= 18). */
  detail?: boolean;
}

/**
 * A static tin can. Server-renderable (useId only).
 * Geometry scales from `w`/`h`.
 */
export function Can({ cx, top, w = 26, h = 30, tone = 'var(--you)', face = true, stroke = 2, facing = 'front', lean = 0, detail, ...rest }: CanProps) {
  const gid = useSvgId('can');
  const d = canDims(cx, top, w, h, facing);
  const art = (
    <>
      <CanArt d={d} tone={tone} gradId={gid} stroke={stroke} detail={detail ?? w >= 18} />
      {face && <CanFace d={d} tone={tone} stroke={stroke} />}
    </>
  );
  return <g {...rest}>{lean ? <g transform={`rotate(${lean} ${cx} ${d.bottom})`}>{art}</g> : art}</g>;
}

/** Heart-shaped knot outline centred on (0,0), ~10×10 units at scale 1. */
export const KNOT_PATH =
  'M0 3.6 C-1.2 2.6 -5.2 -0.2 -5.2 -3 C-5.2 -5.3 -3.3 -6.6 -1.6 -6.1 C-0.8 -5.9 -0.2 -5.3 0 -4.6 C0.2 -5.3 0.8 -5.9 1.6 -6.1 C3.3 -6.6 5.2 -5.3 5.2 -3 C5.2 -0.2 1.2 2.6 0 3.6 Z';
