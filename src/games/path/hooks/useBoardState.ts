'use client';

/**
 * Board state for the path game (PLAN §4.4): the path, undo stack, backtrack/hint counters,
 * completion (engine.validateSolution) and sessionStorage recovery.
 *
 * Render reads an immutable snapshot (React state). Input handlers read a `live` ref that is
 * updated synchronously on every commit, so fast pointer sequences never see stale state.
 * Consumers re-render once per *step*, never per pointer move.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isAdjacent, nextHint, validateSolution, wallKey } from '@/games/path/engine';
import type { Puzzle, Solution } from '@/games/path/engine';
import { session } from '@/lib/storage';

export type BlockReason =
  | 'not-start' // first cell must be checkpoint 1
  | 'not-adjacent'
  | 'wall'
  | 'visited'
  | 'order' // would reach a checkpoint out of order
  | 'past-end' // legacy (the line may now continue past the last checkpoint); never returned
  | 'out-of-bounds'
  | 'locked'; // completed or disabled

export type MoveResult =
  | { ok: true; kind: 'start' | 'extend' | 'backtrack' | 'truncate'; cell: number; checkpoint?: number }
  | { ok: false; reason: BlockReason; cell: number; wall?: [number, number] };

export interface HintStep {
  truncateTo: number;
  next: number;
}

export interface UseBoardStateOptions {
  puzzle: Puzzle;
  /** Present in solo (local hints). Omit in races; hints then come from the server via `applyHint`. */
  solution?: Solution | null;
  /** Called once when the path becomes a valid full solution. */
  onComplete?: (path: number[], stats: { backtracks: number; hintsUsed: number }) => void;
  /** Called on the first move into an empty board (e.g. start a solo clock). */
  onFirstMove?: () => void;
  /** sessionStorage key for refresh recovery (e.g. KEYS.match(id) or KEYS.solo(levelId)). */
  persistKey?: string;
  /** Path to start with (overrides persisted state). */
  initialPath?: number[];
  /** Lock input (e.g. before the countdown ends, after give-up). */
  locked?: boolean;
}

export interface BoardController {
  puzzle: Puzzle;
  path: number[];
  /** Synchronous view of the current path (for input handlers). */
  getPath: () => readonly number[];
  /** Number of checkpoints reached = index of the next checkpoint to reach. */
  reached: number;
  completed: boolean;
  backtracks: number;
  hintsUsed: number;
  canUndo: boolean;
  locked: boolean;
  /** Fraction of cells covered (0..1), e.g. for opponent progress bars. */
  progress: number;

  /** Start an undoable action (pointer down, key press). Undo snapshots are taken lazily. */
  beginAction: () => void;
  endAction: () => void;
  /** Check whether `cell` can extend the path, without changing anything. */
  check: (cell: number) => MoveResult;
  /** Move toward an orthogonally adjacent cell: extends, or backtracks if it's the previous cell. */
  step: (cell: number) => MoveResult;
  /** Keep path[0..=index]. Counts as a backtrack. */
  truncateTo: (index: number) => MoveResult;
  backtrack: () => MoveResult;
  undo: () => void;
  reset: () => void;
  /** Local hint from the solution (solo). Returns false when no solution is available. */
  hint: () => boolean;
  /** Apply a server-provided hint (race). */
  applyHint: (h: HintStep) => void;
  /** Replace the whole path (e.g. restoring from the server). Clears undo. */
  setPath: (path: number[]) => void;
}

/** Immutable snapshot of the board. */
interface Snap {
  sig: string;
  path: number[];
  undo: number[][];
  backtracks: number;
  hintsUsed: number;
  completed: boolean;
}

type Persisted = Omit<Snap, 'completed'>;

const UNDO_CAP = 60;
/** Max staleness of the sessionStorage copy while drawing (flushed early on pagehide / completion). */
const PERSIST_MS = 250;

export function puzzleSignature(p: Puzzle): string {
  return `${p.size}|${p.checkpoints.join(',')}|${p.walls.map((w) => `${w[0]}-${w[1]}`).join(',')}`;
}

export function useBoardState(opts: UseBoardStateOptions): BoardController {
  const { puzzle, solution, persistKey, initialPath, locked = false } = opts;
  const cbs = useRef({ onComplete: opts.onComplete, onFirstMove: opts.onFirstMove });
  useEffect(() => {
    cbs.current = { onComplete: opts.onComplete, onFirstMove: opts.onFirstMove };
  });

  const geo = useMemo(() => {
    const N = puzzle.size * puzzle.size;
    const cpIndex = new Int16Array(N).fill(-1);
    puzzle.checkpoints.forEach((c, k) => (cpIndex[c] = k));
    const walls = new Set(puzzle.walls.map(([a, b]) => wallKey(a, b)));
    return { N, cpIndex, walls, last: puzzle.checkpoints.length - 1, sig: puzzleSignature(puzzle) };
  }, [puzzle]);

  const reachedOf = useCallback(
    (path: readonly number[]) => {
      let r = 0;
      for (const c of path) if (geo.cpIndex[c] >= 0) r++;
      return r;
    },
    [geo],
  );

  const make = (): Snap => {
    let restored: Persisted | null = null;
    if (!initialPath && persistKey) {
      const p = session.get<Persisted | null>(persistKey, null);
      if (p && p.sig === geo.sig && Array.isArray(p.path)) restored = p;
    }
    const path = initialPath ? initialPath.slice() : restored ? restored.path.slice() : [];
    return {
      sig: geo.sig,
      path,
      undo: restored?.undo ?? [],
      backtracks: restored?.backtracks ?? 0,
      hintsUsed: restored?.hintsUsed ?? 0,
      completed: path.length === geo.N && validateSolution(puzzle, path).ok,
    };
  };

  const [snapState, setSnap] = useState<Snap>(make);
  // New puzzle → fresh state (derived-state pattern: this render already uses the fresh value).
  let snap = snapState;
  if (snapState.sig !== geo.sig) {
    snap = make();
    setSnap(snap);
  }

  const live = useRef<Snap>(snap);
  const meta = useRef({ pending: null as number[] | null, backtrackRun: false, sig: snap.sig });
  const lockedRef = useRef(locked);
  useLayoutEffect(() => {
    live.current = snap;
    lockedRef.current = locked;
    if (meta.current.sig !== snap.sig) meta.current = { pending: null, backtrackRun: false, sig: snap.sig };
  });

  // Persistence is throttled (perf): a synchronous sessionStorage write + JSON of the path and undo
  // stack on every step was main-thread work inside the pointer handler. Writes happen at most every
  // PERSIST_MS, immediately on completion, and are flushed on pagehide / tab hidden / unmount, so a
  // refresh still restores the board.
  const persistQ = useRef<{ key: string; st: Snap } | null>(null);
  const persistT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushPersist = useCallback(() => {
    if (persistT.current) clearTimeout(persistT.current);
    persistT.current = null;
    const q = persistQ.current;
    persistQ.current = null;
    if (!q) return;
    session.set<Persisted>(q.key, {
      sig: q.st.sig,
      path: q.st.path,
      undo: q.st.undo.slice(-20),
      backtracks: q.st.backtracks,
      hintsUsed: q.st.hintsUsed,
    });
  }, []);
  const persist = useCallback(
    (st: Snap) => {
      if (!persistKey) return;
      persistQ.current = { key: persistKey, st };
      if (st.completed) flushPersist();
      else if (!persistT.current) persistT.current = setTimeout(flushPersist, PERSIST_MS);
    },
    [persistKey, flushPersist],
  );
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden') flushPersist();
    };
    window.addEventListener('pagehide', flushPersist);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pagehide', flushPersist);
      document.removeEventListener('visibilitychange', onVis);
      flushPersist();
    };
  }, [flushPersist]);

  /** Commit a new path: undo snapshot, counters, completion check, persistence, re-render. */
  const commit = useCallback(
    (
      next: number[],
      o: { countBacktrack?: boolean; snapshot?: boolean; hint?: boolean; undo?: number[][] } = {},
    ) => {
      const { countBacktrack = false, snapshot = true, hint = false } = o;
      const st = live.current;
      const m = meta.current;
      let undoStack = o.undo ?? st.undo;
      if (snapshot) {
        undoStack = [...undoStack, m.pending ?? st.path];
        if (undoStack.length > UNDO_CAP) undoStack = undoStack.slice(-UNDO_CAP);
        m.pending = null;
      }
      let backtracks = st.backtracks;
      if (countBacktrack) {
        if (!m.backtrackRun) backtracks++;
        m.backtrackRun = true;
      } else if (next.length > st.path.length || hint) {
        m.backtrackRun = false;
      }
      const completed = next.length === geo.N && validateSolution(puzzle, next).ok;
      const ns: Snap = {
        sig: st.sig,
        path: next,
        undo: undoStack,
        backtracks,
        hintsUsed: st.hintsUsed + (hint ? 1 : 0),
        completed,
      };
      live.current = ns;
      persist(ns);
      setSnap(ns);
      if (st.path.length === 0 && next.length > 0) cbs.current.onFirstMove?.();
      if (completed && !st.completed) cbs.current.onComplete?.(next.slice(), { backtracks, hintsUsed: ns.hintsUsed });
    },
    [geo.N, persist, puzzle],
  );

  const check = useCallback(
    (cell: number): MoveResult => {
      const st = live.current;
      if (lockedRef.current || st.completed) return { ok: false, reason: 'locked', cell };
      if (cell < 0 || cell >= geo.N) return { ok: false, reason: 'out-of-bounds', cell };
      const path = st.path;
      if (path.length === 0) {
        return cell === puzzle.checkpoints[0]
          ? { ok: true, kind: 'start', cell, checkpoint: 0 }
          : { ok: false, reason: 'not-start', cell };
      }
      const end = path[path.length - 1];
      if (!isAdjacent(puzzle.size, end, cell)) return { ok: false, reason: 'not-adjacent', cell };
      if (geo.walls.has(wallKey(end, cell))) {
        return { ok: false, reason: 'wall', cell, wall: end < cell ? [end, cell] : [cell, end] };
      }
      if (path.includes(cell)) return { ok: false, reason: 'visited', cell };
      // Free-end rules: the line may continue past the last checkpoint to cover the remaining cells.
      const k = geo.cpIndex[cell];
      if (k >= 0 && k !== reachedOf(path)) return { ok: false, reason: 'order', cell };
      return { ok: true, kind: 'extend', cell, checkpoint: k >= 0 ? k : undefined };
    },
    [geo, puzzle, reachedOf],
  );

  const truncateTo = useCallback(
    (index: number): MoveResult => {
      const st = live.current;
      const cell = st.path[index];
      if (lockedRef.current || st.completed) return { ok: false, reason: 'locked', cell: cell ?? -1 };
      if (index < 0 || index >= st.path.length - 1) return { ok: false, reason: 'visited', cell: cell ?? -1 };
      const kind = index === st.path.length - 2 ? 'backtrack' : 'truncate';
      commit(st.path.slice(0, index + 1), { countBacktrack: true });
      return { ok: true, kind, cell };
    },
    [commit],
  );

  const backtrack = useCallback((): MoveResult => {
    const st = live.current;
    if (st.path.length <= 1 || lockedRef.current || st.completed) {
      return { ok: false, reason: 'locked', cell: st.path[0] ?? -1 };
    }
    const cell = st.path[st.path.length - 2];
    commit(st.path.slice(0, -1), { countBacktrack: true });
    return { ok: true, kind: 'backtrack', cell };
  }, [commit]);

  const step = useCallback(
    (cell: number): MoveResult => {
      const st = live.current;
      const path = st.path;
      if (path.length >= 2 && cell === path[path.length - 2] && !lockedRef.current && !st.completed) {
        return backtrack();
      }
      const r = check(cell);
      if (r.ok) commit([...path, cell]);
      return r;
    },
    [backtrack, check, commit],
  );

  const beginAction = useCallback(() => {
    meta.current.pending = live.current.path.slice();
  }, []);
  const endAction = useCallback(() => {
    meta.current.pending = null;
  }, []);

  const undo = useCallback(() => {
    const st = live.current;
    if (lockedRef.current || st.completed || st.undo.length === 0) return;
    const prev = st.undo[st.undo.length - 1];
    meta.current.pending = null;
    commit(prev, { snapshot: false, countBacktrack: prev.length < st.path.length, undo: st.undo.slice(0, -1) });
  }, [commit]);

  const reset = useCallback(() => {
    const st = live.current;
    if (lockedRef.current || st.completed || st.path.length === 0) return;
    commit([], { countBacktrack: st.path.length > 1 });
  }, [commit]);

  const applyHint = useCallback(
    ({ truncateTo: keep, next }: HintStep) => {
      const st = live.current;
      if (lockedRef.current || st.completed) return;
      const base = st.path.slice(0, Math.max(0, keep));
      if (next >= 0 && base[base.length - 1] !== next) base.push(next);
      commit(base, { hint: true });
    },
    [commit],
  );

  const hint = useCallback(() => {
    if (!solution || solution.length === 0) return false;
    const st = live.current;
    if (lockedRef.current || st.completed) return false;
    applyHint(nextHint(puzzle, solution, st.path));
    return true;
  }, [applyHint, puzzle, solution]);

  const setPath = useCallback(
    (path: number[]) => {
      commit(path.slice(), { snapshot: false, undo: [] });
    },
    [commit],
  );

  const getPath = useCallback(() => live.current.path, []);

  return {
    puzzle,
    path: snap.path,
    getPath,
    reached: reachedOf(snap.path),
    completed: snap.completed,
    backtracks: snap.backtracks,
    hintsUsed: snap.hintsUsed,
    canUndo: snap.undo.length > 0 && !snap.completed && !locked,
    locked: locked || snap.completed,
    progress: snap.path.length / geo.N,
    beginAction,
    endAction,
    check,
    step,
    truncateTo,
    backtrack,
    undo,
    reset,
    hint,
    applyHint,
    setPath,
  };
}
