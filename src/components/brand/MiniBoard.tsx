/**
 * A tiny static 4×4 Zip board for marketing/thumbnails: a finished thread through four numbers.
 * Pure SVG, server-renderable.
 */
const SIZE = 4;
const PATH = [0, 1, 2, 3, 7, 6, 5, 4, 8, 12, 13, 9, 10, 14, 15, 11];
const CHECKPOINTS: Array<[number, number]> = [
  [0, 1],
  [3, 2],
  [12, 3],
  [11, 4],
];

export function MiniBoard({ width = 132, className, who = 'you' }: { width?: number; className?: string; who?: 'you' | 'them' }) {
  const c = (i: number) => ({ x: (i % SIZE) * 25 + 12.5, y: Math.floor(i / SIZE) * 25 + 12.5 });
  const d = PATH.map((i, k) => `${k ? 'L' : 'M'}${c(i).x} ${c(i).y}`).join('');
  const color = who === 'you' ? 'var(--you)' : 'var(--them)';
  let grid = '';
  for (let i = 1; i < SIZE; i++) grid += `M${i * 25} 0V100M0 ${i * 25}H100`;
  return (
    <svg width={width} height={width} viewBox="-3 -3 106 106" className={className} aria-hidden fill="none">
      <rect x={-1.5} y={-1.5} width={103} height={103} rx={12} fill="var(--surface)" stroke="var(--line)" strokeWidth={1} />
      <path d={grid} stroke="var(--line)" strokeWidth={0.8} />
      <line x1={50} y1={77} x2={50} y2={98} stroke="var(--wall)" strokeWidth={3} strokeLinecap="round" />
      <path d={d} stroke={color} strokeOpacity={0.9} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />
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
