'use client';

import { m } from 'motion/react';
import { useState } from 'react';
import { useCalmMotion } from './MotionPrefs';

const SIZE = 4;
const PATH = [0, 1, 2, 3, 7, 6, 5, 4, 8, 12, 13, 9, 10, 14, 15, 11];
const CHECKPOINTS: Array<[number, number]> = [
  [0, 1],
  [3, 2],
  [12, 3],
  [11, 4],
];
const c = (i: number) => ({ x: (i % SIZE) * 25 + 12.5, y: Math.floor(i / SIZE) * 25 + 12.5 });
const D = PATH.map((i, k) => `${k ? 'L' : 'M'}${c(i).x} ${c(i).y}`).join('');
let GRID = '';
for (let i = 1; i < SIZE; i++) GRID += `M${i * 25} 0V100M0 ${i * 25}H100`;

/**
 * The Zip card thumbnail: a 4×4 board whose thread draws itself once on arrival, and again when
 * the card is hovered (desktop) or `replay` changes (§3.3 #16, #17).
 */
export function ZipThumb({ width = 112, replay = 0, className }: { width?: number; replay?: number; className?: string }) {
  const calm = useCalmMotion();
  const [hover, setHover] = useState(0);
  const key = `${replay}-${hover}`;
  return (
    <svg
      width={width}
      height={width}
      viewBox="-3 -3 106 106"
      className={className}
      aria-hidden
      fill="none"
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHover((h) => h + 1)}
    >
      <rect x={-1.5} y={-1.5} width={103} height={103} rx={12} fill="var(--surface)" stroke="var(--line)" strokeWidth={1} />
      <path d={GRID} stroke="var(--line)" strokeWidth={0.8} />
      <line x1={50} y1={77} x2={50} y2={98} stroke="var(--wall)" strokeWidth={3} strokeLinecap="round" />
      <m.path
        key={key}
        d={D}
        stroke="var(--you)"
        strokeOpacity={0.9}
        strokeWidth={8}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={calm ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.1, ease: [0.2, 0, 0, 1], delay: 0.15 }}
      />
      {CHECKPOINTS.map(([cell, n]) => (
        <g key={n} transform={`translate(${c(cell).x} ${c(cell).y})`}>
          <circle r={7.5} fill="var(--ink)" />
          <text textAnchor="middle" dominantBaseline="central" y={0.5} fontSize={9.5} fontWeight={600} fill="var(--bg)" style={{ fontFamily: 'var(--font-display)' }}>
            {n}
          </text>
        </g>
      ))}
    </svg>
  );
}
