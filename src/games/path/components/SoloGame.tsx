'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Level } from '@/games/path/engine';
import { haptic } from '@/lib/haptics';
import { KEYS, session } from '@/lib/storage';
import { markInstallEligible } from '@/lib/pwa';
import { cx } from '@/components/ui/cx';
import { useBoardState } from '../hooks/useBoardState';
import { Board } from './Board';
import { Controls } from './Controls';
import { Timer } from './Timer';
import { CompletionSheet } from './CompletionSheet';

export interface SoloResult {
  levelId: string;
  timeMs: number;
  backtracks: number;
  hintsUsed: number;
  path: number[];
}

export interface SoloGameProps {
  /** Must include `solution` for local hints (solo levels ship with it). */
  level: Level;
  /** Called once when solved (Sprint 2: POST /api/solo/runs, update bests). */
  onComplete?: (result: SoloResult) => void;
  /** "another one": load the next level. */
  onNext?: () => void;
  /** Previous best for this size/difficulty (for the completion sheet). */
  bestMs?: number | null;
  /** Restore an in-progress board after a refresh (sessionStorage). Default true. */
  persist?: boolean;
  /** Slot above the timer (e.g. an AppBar). */
  header?: ReactNode;
  className?: string;
}

interface TimeState {
  startedAt: number | null;
  stoppedAt: number | null;
}

const NO_TIME: TimeState = { startedAt: null, stoppedAt: null };

/**
 * Single-player board: timer (starts on the first move), board, undo/reset/hint, and a completion
 * sheet with time + backtracks + "another one". API-agnostic: Sprint 2 wires it at /games/path/solo.
 * State resets whenever `level.id` changes.
 */
export function SoloGame(props: SoloGameProps) {
  return <SoloGameInner key={props.level.id} {...props} />;
}

function SoloGameInner({ level, onComplete, onNext, bestMs, persist = true, header, className }: SoloGameProps) {
  const timeKey = `${KEYS.solo(level.id)}:t`;
  const [time, setTime] = useState<TimeState>(() => (persist ? session.get<TimeState>(timeKey, NO_TIME) : NO_TIME));
  const timeRef = useRef(time);
  useEffect(() => {
    timeRef.current = time;
  }, [time]);
  const [sheet, setSheet] = useState(false);
  const [result, setResult] = useState<SoloResult | null>(null);
  // Best time as it was before this solve (the parent may update bestMs in onComplete).
  const bestRef = useRef(bestMs ?? null);
  const [bestBefore, setBestBefore] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    if (result == null) bestRef.current = bestMs ?? null;
  }, [bestMs, result]);
  const sheetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (sheetTimer.current) clearTimeout(sheetTimer.current);
  }, []);

  const saveTime = useCallback(
    (t: TimeState) => {
      timeRef.current = t;
      setTime(t);
      if (persist) session.set(timeKey, t);
    },
    [persist, timeKey],
  );

  const board = useBoardState({
    puzzle: level.puzzle,
    solution: level.solution,
    persistKey: persist ? KEYS.solo(level.id) : undefined,
    onFirstMove: () => {
      if (timeRef.current.startedAt == null) saveTime({ startedAt: Date.now(), stoppedAt: null });
    },
    onComplete: (path, stats) => {
      const now = Date.now();
      const started = timeRef.current.startedAt ?? now;
      saveTime({ startedAt: started, stoppedAt: now });
      haptic('success');
      markInstallEligible();
      const r: SoloResult = { levelId: level.id, timeMs: now - started, path, ...stats };
      setBestBefore(bestRef.current);
      setResult(r);
      onComplete?.(r);
      // Let the flourish play before the sheet rises (calm: ≤ 2 things at once).
      sheetTimer.current = setTimeout(() => setSheet(true), 900);
    },
  });

  const elapsed = time.startedAt != null && time.stoppedAt != null ? time.stoppedAt - time.startedAt : 0;
  const subtitle = `${level.size}×${level.size} · ${level.difficulty}${level.code ? ` · ${level.code}` : ''}`;

  return (
    <div className={cx('flex flex-1 flex-col', className)}>
      {header}
      <div className="flex items-end justify-between px-5 pb-3 pt-1">
        <div className="flex min-w-[72px] flex-col">
          <span className="text-[13px] text-muted">
            {level.size}×{level.size} · {level.difficulty}
          </span>
          <span className="text-[12px] text-faint">{level.code}</span>
        </div>
        <Timer startedAt={time.startedAt} stoppedAt={time.stoppedAt} className="text-[30px] leading-none" />
        <div className="flex min-w-[72px] flex-col items-end">
          <span className="text-[13px] text-muted tabular">
            {board.path.length}/{level.size * level.size}
          </span>
          <span className="text-[12px] text-faint tabular">
            {board.completed ? 'tied off ♡' : board.backtracks === 0 ? 'no steps back' : `${board.backtracks} back`}
          </span>
        </div>
      </div>

      <div className="flex flex-1 items-center justify-center px-2">
        <Board puzzle={level.puzzle} controller={board} className="mx-auto max-w-[min(100%,calc(100dvh-280px))]" />
      </div>

      <div className="flex flex-col items-center gap-3 px-4 pt-4" style={{ paddingBottom: 'max(18px, env(safe-area-inset-bottom))' }}>
        {board.completed ? (
          <div className="flex h-[78px] w-full items-center">
            <button
              type="button"
              onClick={() => {
                haptic('press');
                if (onNext) onNext();
                else setSheet(true);
              }}
              className="zip-key h-[54px] w-full rounded-[18px] bg-ink text-[17px] font-medium text-bg tap transition-transform active:scale-[0.97]"
            >
              {onNext ? 'another one, same string →' : 'see how it went'}
            </button>
          </div>
        ) : (
          <Controls
            onUndo={board.undo}
            onReset={board.reset}
            onHint={level.solution ? () => board.hint() : undefined}
            canUndo={board.canUndo}
            pathLength={board.path.length}
          />
        )}
      </div>

      <CompletionSheet
        open={sheet && board.completed}
        onClose={() => setSheet(false)}
        timeMs={result?.timeMs ?? elapsed}
        backtracks={board.backtracks}
        hintsUsed={board.hintsUsed}
        bestMs={bestBefore === undefined ? bestMs : bestBefore}
        subtitle={subtitle}
        onNext={
          onNext
            ? () => {
                setSheet(false);
                onNext();
              }
            : undefined
        }
      />
    </div>
  );
}
