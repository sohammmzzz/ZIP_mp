import type { SVGProps } from 'react';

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
}

/**
 * A small tin can, drawn with the app's colour tokens (dark mode for free).
 * Geometry scales from `w`/`h`; everything is integer-friendly so it stays crisp at icon sizes.
 */
export function Can({ cx, top, w = 26, h = 30, tone = 'var(--you)', face = true, stroke = 2, ...rest }: CanProps) {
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
  return (
    <g {...rest}>
      {/* body */}
      <path
        d={`M${x0} ${rimY} V${bottom - ry} A${r} ${ry} 0 0 0 ${x1} ${bottom - ry} V${rimY}`}
        fill="var(--surface)"
        stroke="var(--ink)"
        strokeWidth={stroke}
        strokeLinejoin="round"
      />
      {/* label band */}
      <path
        d={`M${x0} ${bandTop} A${r} ${ry} 0 0 0 ${x1} ${bandTop} V${bandBot} A${r} ${ry} 0 0 1 ${x0} ${bandBot} Z`}
        fill={tone}
        opacity={0.92}
      />
      <path
        d={`M${x0} ${rimY} V${bottom - ry} A${r} ${ry} 0 0 0 ${x1} ${bottom - ry} V${rimY}`}
        fill="none"
        stroke="var(--ink)"
        strokeWidth={stroke}
        strokeLinejoin="round"
      />
      {/* rim */}
      <ellipse cx={cx} cy={rimY} rx={r} ry={ry} fill="var(--surface-2)" stroke="var(--ink)" strokeWidth={stroke} />
      <ellipse cx={cx} cy={rimY + ry * 0.12} rx={r - w * 0.14} ry={ry * 0.45} fill="none" stroke="var(--ink)" strokeWidth={stroke * 0.5} opacity={0.35} />
      {face && (
        <>
          <circle cx={cx - eyeDx} cy={eyeY} r={w * 0.055} fill="var(--ink)" />
          <circle cx={cx + eyeDx} cy={eyeY} r={w * 0.055} fill="var(--ink)" />
          <path
            d={`M${cx - w * 0.06} ${eyeY + w * 0.09} q${w * 0.06} ${w * 0.055} ${w * 0.12} 0`}
            fill="none"
            stroke="var(--ink)"
            strokeWidth={stroke * 0.55}
            strokeLinecap="round"
          />
          <ellipse cx={cx - eyeDx - w * 0.1} cy={eyeY + w * 0.1} rx={w * 0.08} ry={w * 0.045} fill={tone} opacity={0.45} />
          <ellipse cx={cx + eyeDx + w * 0.1} cy={eyeY + w * 0.1} rx={w * 0.08} ry={w * 0.045} fill={tone} opacity={0.45} />
        </>
      )}
    </g>
  );
}

/** Heart-shaped knot outline centred on (0,0), ~10×10 units at scale 1. */
export const KNOT_PATH =
  'M0 3.6 C-1.2 2.6 -5.2 -0.2 -5.2 -3 C-5.2 -5.3 -3.3 -6.6 -1.6 -6.1 C-0.8 -5.9 -0.2 -5.3 0 -4.6 C0.2 -5.3 0.8 -5.9 1.6 -6.1 C3.3 -6.6 5.2 -5.3 5.2 -3 C5.2 -0.2 1.2 2.6 0 3.6 Z';
