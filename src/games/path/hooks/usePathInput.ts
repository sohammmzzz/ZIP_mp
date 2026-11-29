'use client';

/**
 * Pointer + keyboard input for the path board (PLAN §4.4).
 *
 *  - press on checkpoint 1 (empty path) or on the path end to start drawing (pointer capture)
 *  - pressing an earlier path cell truncates to it and keeps drawing from there
 *  - pressing a free neighbour of the end extends immediately
 *  - drag across cells; fast drags that skip cells are walked one cell at a time
 *  - dragging back along the line (onto the cell behind the head) backtracks; dragging across any
 *    other part of the line is ignored, so an accidental crossing never loses progress
 *  - illegal moves (wall / not adjacent / revisit / checkpoint out of order) → onBlocked (nudge + haptic)
 *  - keyboard: arrows extend/backtrack, Backspace backtracks, Ctrl/Cmd+Z undoes
 *
 * All pointer bookkeeping lives in refs: pointer moves never re-render React. The board's
 * bounding box is measured on pointer down (one layout read per gesture) and re-measured only if
 * the page scrolls or resizes mid-drag. Every coalesced sample of a move is walked, so fast swipes
 * and corner turns between frames don't cut corners. `onPointer` streams the finger position (in
 * viewBox units) so the Board can draw the thread's head at the finger, synchronously, with no
 * React render in between.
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
  /**
   * Live finger position in viewBox units while drawing (after any steps it caused have been
   * committed), or null when the drag ends. Called at most once per native pointer event.
   */
  onPointer?: (pt: { x: number; y: number } | null) => void;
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
/**
 * Fraction of a cell the pointer must travel past a shared edge before we switch cells (anti-jitter).
 * Was 0.14 (~6px on a 45px cell), which felt sticky. At 0.08 (~3.5px), flipping back and forth across
 * an edge still needs a ~7px reversal, well above finger jitter (1–2px). The head is drawn at the
 * finger regardless; this only decides when the cell is committed.
 */
const HYSTERESIS = 0.08;

export function usePathInput({ svgRef, geometry, controller, disabled, onBlocked, onMove, onPointer }: UsePathInputOptions): PathInputHandlers {
  const g = geometry;
  const ctl = useRef(controller);
  const cbs = useRef({ onBlocked, onMove, onPointer, disabled });
  useEffect(() => {
    ctl.current = controller;
    cbs.current = { onBlocked, onMove, onPointer, disabled };
  });

  const drag = useRef<{
    id: number;
    rect: DOMRect;
    /** Set by scroll / resize listeners; the next move re-measures (one layout read). */
    stale: boolean;
    lastCell: number;
    /** The finger crossed the line away from the head; drawing resumes when it returns to the head. */
    detached: boolean;
    lastBlockCell: number;
    lastBlockAt: number;
  } | null>(null);
  const unlisten = useRef<(() => void) | null>(null);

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
      const d = drag.current;
      if (target === end) {
        if (d) d.detached = false;
        return;
      }
      const idx = path.indexOf(target);
      if (d?.detached && idx < 0) {
        // The finger wandered off over the line. Don't auto-walk the head across the board to
        // wherever it is now; pick up again only once it's back on (or right next to) the head.
        const er = Math.floor(end / g.size);
        const tr0 = Math.floor(target / g.size);
        if (Math.abs(er - tr0) + Math.abs((end % g.size) - (target % g.size)) !== 1) return;
        const r = c.check(target);
        if (r.ok) {
          d.detached = false;
          moved(c.step(target));
        }
        return;
      }
      if (idx >= 0) {
        // Back onto the line mid-drag. Only RETRACING undoes: the cell just behind the head steps
        // back one, and a fast retrace that skipped that cell (path[len-3] is never a neighbour of
        // the head, so the finger must have come back over path[len-2]) steps back two. Crossing
        // any other part of the line does nothing, so a slip near the end can't wipe a long line.
        // To cut back on purpose: press an earlier cell (pointer down), undo, or retrace.
        if (idx === path.length - 2 || idx === path.length - 3) {
          moved(idx === path.length - 2 ? c.backtrack() : c.truncateTo(idx));
          if (d) d.detached = false;
        } else if (d) d.detached = true;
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
      if (document.activeElement !== svg) svg.focus({ preventScroll: true });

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
        drag.current = { id: e.pointerId, rect, stale: false, lastCell: cell, detached: false, lastBlockCell: -1, lastBlockAt: 0 };
        try {
          svg.setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
        // A stale rect after the page scrolls/resizes mid-drag maps the finger to the wrong cell.
        const mark = () => {
          if (drag.current) drag.current.stale = true;
        };
        unlisten.current?.();
        window.addEventListener('scroll', mark, { capture: true, passive: true });
        window.addEventListener('resize', mark, { passive: true });
        window.visualViewport?.addEventListener('resize', mark, { passive: true });
        unlisten.current = () => {
          window.removeEventListener('scroll', mark, { capture: true });
          window.removeEventListener('resize', mark);
          window.visualViewport?.removeEventListener('resize', mark);
        };
        cbs.current.onPointer?.({ x: fx * g.cell, y: fy * g.cell });
      } else {
        c.endAction();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [blocked, moved, svgRef, g.size, g.cell, g.pad],
  );

  /** One pointer sample: commit the cell under it (with hysteresis). */
  const sample = useCallback(
    (fx: number, fy: number) => {
      const d = drag.current;
      if (!d) return;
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
    [reach, g.size],
  );

  const onPointerMove = useCallback(
    (e: PointerEvent<SVGSVGElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      if (d.stale) {
        const svg = svgRef.current;
        if (svg) d.rect = svg.getBoundingClientRect();
        d.stale = false;
      }
      // Walk every sample the browser merged into this event (fast swipes, 120Hz digitisers), so a
      // quick corner turn isn't flattened into one diagonal jump.
      const native = e.nativeEvent;
      const list = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : null;
      let p: { fx: number; fy: number };
      if (list) {
        for (let i = 0; i < list.length - 1; i++) {
          p = toGrid(d.rect, list[i].clientX, list[i].clientY);
          sample(p.fx, p.fy);
          if (!drag.current) return;
        }
      }
      // The dispatched event carries the latest position (some engines return an empty list).
      p = toGrid(d.rect, e.clientX, e.clientY);
      sample(p.fx, p.fy);
      if (drag.current) cbs.current.onPointer?.({ x: p.fx * g.cell, y: p.fy * g.cell });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sample, svgRef, g.size, g.cell, g.pad],
  );

  const end = useCallback(
    (e: PointerEvent<SVGSVGElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      drag.current = null;
      unlisten.current?.();
      unlisten.current = null;
      cbs.current.onPointer?.(null);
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
    if ((disabled || controller?.locked) && drag.current) {
      drag.current = null;
      unlisten.current?.();
      unlisten.current = null;
      cbs.current.onPointer?.(null);
    }
  }, [disabled, controller?.locked]);
  useEffect(() => () => unlisten.current?.(), []);

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: end,
    onPointerCancel: end,
    onLostPointerCapture: end,
    onKeyDown,
  };
}
