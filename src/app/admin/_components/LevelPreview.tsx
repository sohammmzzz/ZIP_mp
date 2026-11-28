'use client';

import { useState } from 'react';
import type { Puzzle } from '@/games/path/engine/types';
import { PuzzleSvg } from './PuzzleSvg';

export function LevelPreview({ puzzle, solution, size = 300 }: { puzzle: Puzzle; solution: number[]; size?: number }) {
  const [show, setShow] = useState(false);
  return (
    <div className="flex flex-col items-start gap-2">
      <PuzzleSvg puzzle={puzzle} solution={solution} showSolution={show} size={size} />
      <label className="flex items-center gap-2 text-sm text-muted">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="size-4 accent-[var(--you)]" />
        show solution
      </label>
    </div>
  );
}
