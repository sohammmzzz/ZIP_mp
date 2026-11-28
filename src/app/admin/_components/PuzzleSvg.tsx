import type { Puzzle } from '@/games/path/engine/types';

/**
 * Read-only puzzle renderer for the admin: grid, walls, numbered checkpoints and (optionally) the
 * solution path. Pure SVG, works in server and client components.
 */
export function PuzzleSvg({ puzzle, solution, showSolution = false, size = 280 }: { puzzle: Puzzle; solution?: number[]; showSolution?: boolean; size?: number }) {
  const n = puzzle.size;
  const C = 40;
  const pad = 4;
  const W = n * C + pad * 2;
  const xy = (idx: number) => ({ x: pad + (idx % n) * C + C / 2, y: pad + Math.floor(idx / n) * C + C / 2 });
  const walls = puzzle.walls.map(([a0, b0]) => {
    const a = Math.min(a0, b0);
    const b = Math.max(a0, b0);
    const r = Math.floor(a / n);
    const c = a % n;
    if (b === a + 1) {
      // vertical wall on the right edge of a
      const x = pad + (c + 1) * C;
      return { x1: x, y1: pad + r * C, x2: x, y2: pad + (r + 1) * C };
    }
    // b === a + n: horizontal wall on the bottom edge of a
    const y = pad + (r + 1) * C;
    return { x1: pad + c * C, y1: y, x2: pad + (c + 1) * C, y2: y };
  });
  const path = showSolution && solution?.length ? solution.map((i) => { const p = xy(i); return `${p.x},${p.y}`; }).join(' ') : null;

  return (
    <svg viewBox={`0 0 ${W} ${W}`} width={size} height={size} role="img" aria-label={`${n}×${n} puzzle with ${puzzle.checkpoints.length} checkpoints`} className="max-w-full h-auto">
      <rect x={pad} y={pad} width={n * C} height={n * C} rx={8} fill="var(--surface)" stroke="var(--line)" strokeWidth={1.5} />
      {Array.from({ length: n - 1 }, (_, i) => (
        <g key={i} stroke="var(--line)" strokeWidth={1}>
          <line x1={pad + (i + 1) * C} y1={pad} x2={pad + (i + 1) * C} y2={pad + n * C} />
          <line x1={pad} y1={pad + (i + 1) * C} x2={pad + n * C} y2={pad + (i + 1) * C} />
        </g>
      ))}
      {path && <polyline points={path} fill="none" stroke="var(--you)" strokeOpacity={0.55} strokeWidth={14} strokeLinecap="round" strokeLinejoin="round" />}
      {walls.map((w, i) => (
        <line key={i} {...w} stroke="var(--wall)" strokeWidth={5} strokeLinecap="round" />
      ))}
      {puzzle.checkpoints.map((idx, k) => {
        const p = xy(idx);
        return (
          <g key={idx}>
            <circle cx={p.x} cy={p.y} r={13} fill="var(--ink)" />
            <text x={p.x} y={p.y} dy="0.35em" textAnchor="middle" fontSize={14} fontWeight={700} fill="var(--bg)" style={{ fontFamily: 'var(--font-sans)' }}>
              {k + 1}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
