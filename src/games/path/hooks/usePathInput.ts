'use client';

/**
 * Pointer + keyboard input for the path board (PLAN §4.4).
 *
 *  - press on checkpoint 1 (empty path) or on the path end to start drawing (pointer capture)
 *  - pressing an earlier path cell truncates to it and keeps drawing from there
 *  - pressing a free neighbour of the end extends immediately
 *  - drag across cells; fast drags that skip cells are walked one cell at a time
 *  - dragging onto the previous cell backtracks; onto an earlier path cell truncates
 *  - illegal moves (wall / not adjacent / revisit / checkpoint out of order) → onBlocked (nudge + haptic)
 *  - keyboard: arrows extend/backtrack, Backspace backtracks, Ctrl/Cmd+Z undoes
 *
 * All pointer bookkeeping lives in refs: pointer moves never re-render React. The board's
 * bounding box is measured on pointer down (one layout read per gesture).
 */
import { useCallback, useEffect, useRef, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import type { BlockReason, BoardController, MoveResult } from './useBoardState';
import { haptic } from '@/lib/haptics';

export interface BoardGeometry {
  size: number;
  /** viewBox units per cell. */
  cell: number;
  /** viewBox padding around the grid. */
  pad: number;
}

export interface UsePathInputOptions {
  svgRef: RefObject<SVGSVGElement | null>;
  geometry: BoardGeometry;
  controller: BoardController | null | undefined;
  disabled?: boolean;
  /** Visual feedback for an illegal move (Board shakes the cell / flashes the wall). */
  onBlocked?: (cell: number, reason: BlockReason, wall?: [number, number]) => void;
  /** Any successful move (Board uses it to reset the idle timer). */
  onMove?: (r: MoveResult) => void;
}

export interface PathInputHandlers {
  onPointerDown: (e: PointerEvent<SVGSVGElement>) => void;
  onPointerMove: (e: PointerEvent<SVGSVGElement>) => void;
  onPointerUp: (e: PointerEvent<SVGSVGElement>) => void;
  onPointerCancel: (e: PointerEvent<SVGSVGElement>) => void;
  onLostPointerCapture: (e: PointerEvent<SVGSVGElement>) => void;
  onKeyDown: (e: KeyboardEvent<SVGSVGElement>) => void;
}

const BLOCK_COOLDOWN_MS = 220;
/** Fraction of a cell the pointer must travel past a shared edge before we switch cells (anti-jitter). */
const HYSTERESIS = 0.14;

export function usePathInput({ svgRef, geometry, controller, disabled, onBlocked, onMove }: UsePathInputOptions): PathInputHandlers {
  const g = geometry;
  const ctl = useRef(controller);
  const cbs = useRef({ onBlocked, onMove, disabled });
  useEffect(() => {
    ctl.current = controller;
    cbs.current = { onBlocked, onMove, disabled };
  });

  const drag = useRef<{
    id: number;
    rect: DOMRect;
    lastCell: number;
    lastBlockCell: number;
    lastBlockAt: number;
  } | null>(null);

  const blocked = useCallback((r: Extract<MoveResult, { ok: false }>, force = false) => {
    if (r.reason === 'locked') return;
    const d = drag.current;
    const now = performance.now();
    if (!force && d) {
      if (d.lastBlockCell === r.cell && now - d.lastBlockAt < 1000) return;
      if (now - d.lastBlockAt < BLOCK_COOLDOWN_MS) return;
      d.lastBlockCell = r.cell;
      d.lastBlockAt = now;
    }
    haptic('blocked');
    cbs.current.onBlocked?.(r.cell, r.reason, r.wall);
  }, []);

  const moved = useCallback((r: MoveResult) => {
    if (!r.ok) return;
    if (r.checkpoint !== undefined && (r.kind === 'extend' || r.kind === 'start')) haptic('checkpoint');
    cbs.current.onMove?.(r);
  }, []);

  /** Fractional grid coordinates of a client point, or null outside the svg. */
  const toGrid = (rect: DOMRect, clientX: number, clientY: number) => {
    const total = g.size * g.cell + g.pad * 2;
    const x = ((clientX - rect.left) / rect.width) * total - g.pad;
    const y = ((clientY - rect.top) / rect.height) * total - g.pad;
    return { fx: x / g.cell, fy: y / g.cell };
  };

  const cellAt = (fx: number, fy: number) => {
    const c = Math.floor(fx);
    const r = Math.floor(fy);
    if (c < 0 || r < 0 || c >= g.size || r >= g.size) return -1;
    return r * g.size + c;
  };

  /** Apply the pointer entering `target` from the current path end. */
  const reach = useCallback(
    (target: number) => {
      const c = ctl.current;
      if (!c) return;
      const path = c.getPath();
      if (path.length === 0) return;
      const end = path[path.length - 1];
      if (target === end) return;
      const idx = path.indexOf(target);
      if (idx >= 0) {
        // Back onto the path: previous cell = backtrack, earlier = truncate.
        const r = idx === path.length - 2 ? c.backtrack() : c.truncateTo(idx);
        moved(r);
        return;
      }
      // Walk toward the target one orthogonal cell at a time (fast drags skip cells).
      const tr = Math.floor(target / g.size);
      const tc = target % g.size;
      for (let guard = 0; guard < g.size * 2; guard++) {
        const p = c.getPath();
        const e = p[p.length - 1];
        if (e === target) break;
        const er = Math.floor(e / g.size);
        const ec = e % g.size;
        const dr = tr - er;
        const dc = tc - ec;
        const vertFirst = Math.abs(dr) > Math.abs(dc);
        const cands: number[] = [];
        const vStep = dr !== 0 ? e + Math.sign(dr) * g.size : -1;
        const hStep = dc !== 0 ? e + Math.sign(dc) : -1;
        if (vertFirst) cands.push(vStep, hStep);
        else cands.push(hStep, vStep);
        let progressed = false;
        let firstFail: Extract<MoveResult, { ok: false }> | null = null;
        for (const n of cands) {
          if (n < 0) continue;
          const r = c.check(n);
          if (r.ok) {
            moved(c.step(n));
            progressed = true;
            break;
          }
          if (!firstFail) firstFail = r;
        }
        if (!progressed) {
          if (firstFail) blocked(firstFail);
          break;
        }
      }
    },
    [blocked, g.size, moved],
  );

  const onPointerDown = useCallback(
    (e: PointerEvent<SVGSVGElement>) => {
      const c = ctl.current;
      if (!c || cbs.current.disabled || c.locked) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (drag.current) return; // ignore a second finger
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const { fx, fy } = toGrid(rect, e.clientX, e.clientY);
      const cell = cellAt(fx, fy);
      if (cell < 0) return;
      e.preventDefault();
      svg.focus({ preventScroll: true });

      const path = c.getPath();
      c.beginAction();
      let draw = false;
      if (path.length === 0) {
        const r = c.step(cell);
        if (r.ok) {
          moved(r);
          draw = true;
        } else blocked(r, true);
      } else {
        const end = path[path.length - 1];
        const idx = path.indexOf(cell);
        if (cell === end) draw = true;
        else if (idx >= 0) {
          moved(c.truncateTo(idx));
          draw = true;
        } else {
          const r = c.check(cell);
          if (r.ok) {
            moved(c.step(cell));
            draw = true;
          } else blocked(r, true);
        }
      }
      if (draw) {
        drag.current = { id: e.pointerId, rect, lastCell: cell, lastBlockCell: -1, lastBlockAt: 0 };
        try {
          svg.setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
      } else {
        c.endAction();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [blocked, moved, svgRef, g.size, g.cell, g.pad],
  );

  const onPointerMove = useCallback(
    (e: PointerEvent<SVGSVGElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const { fx, fy } = toGrid(d.rect, e.clientX, e.clientY);
      const cell = cellAt(fx, fy);
      if (cell < 0 || cell === d.lastCell) return;
      // Hysteresis: when moving into an orthogonal neighbour, require a little travel past the edge.
      const lr = Math.floor(d.lastCell / g.size);
      const lc = d.lastCell % g.size;
      const r = Math.floor(cell / g.size);
      const c = cell % g.size;
      if (Math.abs(r - lr) + Math.abs(c - lc) === 1) {
        const into = r !== lr ? (r > lr ? fy - r : r + 1 - fy) : c > lc ? fx - c : c + 1 - fx;
        if (into < HYSTERESIS) return;
      }
      d.lastCell = cell;
      reach(cell);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reach, g.size, g.cell, g.pad],
  );

  const end = useCallback(
    (e: PointerEvent<SVGSVGElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      drag.current = null;
      ctl.current?.endAction();
      try {
        svgRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
    },
    [svgRef],
  );

  const onKeyDown = useCallback(
    (e: KeyboardEvent<SVGSVGElement>) => {
      const c = ctl.current;
      if (!c || cbs.current.disabled) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        c.undo();
        return;
      }
      if (c.locked) return;
      const dirs: Record<string, [number, number]> = {
        ArrowUp: [-1, 0],
        ArrowDown: [1, 0],
        ArrowLeft: [0, -1],
        ArrowRight: [0, 1],
      };
      if (e.key === 'Backspace') {
        e.preventDefault();
        c.beginAction();
        moved(c.backtrack());
        c.endAction();
        return;
      }
      const dir = dirs[e.key];
      if (!dir) return;
      e.preventDefault();
      const path = c.getPath();
      c.beginAction();
      if (path.length === 0) {
        moved(c.step(c.puzzle.checkpoints[0]));
        c.endAction();
        return;
      }
      const end = path[path.length - 1];
      const r = Math.floor(end / g.size) + dir[0];
      const col = (end % g.size) + dir[1];
      if (r < 0 || col < 0 || r >= g.size || col >= g.size) {
        blocked({ ok: false, reason: 'out-of-bounds', cell: end }, true);
        c.endAction();
        return;
      }
      const res = c.step(r * g.size + col);
      if (res.ok) moved(res);
      else blocked(res, true);
      c.endAction();
    },
    [blocked, g.size, moved],
  );

  // Cancel an in-flight drag if the controller gets locked (e.g. time's up).
  useEffect(() => {
    if (disabled || controller?.locked) drag.current = null;
  }, [disabled, controller?.locked]);

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: end,
    onPointerCancel: end,
    onLostPointerCapture: end,
    onKeyDown,
  };
}
