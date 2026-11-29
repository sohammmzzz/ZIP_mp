/**
 * Pure geometry for the Zip thread (no React, no DOM), shared by Board.tsx and unit tests.
 *
 * While a finger is down, the thread's head is drawn *at the finger*: the last committed cell
 * centre is joined to the pointer's projection onto one legal grid axis (a "rubber band"). The
 * projection is continuous across steps: just before a step the head sits ~0.58 cell past the old
 * end; just after, it sits ~0.42 cell behind the new end on the same axis, i.e. the same point.
 */

export interface Pt {
  x: number;
  y: number;
}

export type Axis = 'h' | 'v';

export function buildD(pts: readonly Pt[]): string {
  if (pts.length === 0) return '';
  let d = `M${pts[0].x} ${pts[0].y}`;
  if (pts.length === 1) return d + `L${pts[0].x + 0.01} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) d += `L${pts[i].x} ${pts[i].y}`;
  return d;
}

export interface RubberInput {
  size: number;
  cell: number;
  /** The committed path (cell indices). Non-empty. */
  path: readonly number[];
  /** Pointer in viewBox units (same space as cell centres). */
  pointer: Pt;
  /** Axis chosen on the previous frame (stickiness at diagonals). */
  axis: Axis | null;
  /** Can the path extend into `cell`? (controller.check(cell).ok) */
  canExtend: (cell: number) => boolean;
  /** Can the path step back (false when locked / completed)? */
  canRetract: boolean;
}

export interface RubberResult {
  /** 'extend': tail = [end, head]. 'retract': tail = [prev, head] and the body drops its last segment. */
  mode: 'none' | 'extend' | 'retract';
  head: Pt;
  axis: Axis | null;
}

/** How far the head may run along a legal axis, in cells (the step fires at ~0.58). */
export const RUBBER_REACH = 0.9;
/** A blocked direction still "gives" a little: fraction of travel, capped (cells). */
const BLOCKED_GIVE = 0.1;
const BLOCKED_GIVE_MAX = 0.06;
/** The other axis must win by this much (cells) before we switch (no flicker at diagonals). */
const AXIS_STICK = 0.08;

export function rubberHead(o: RubberInput): RubberResult {
  const { size, cell, path, pointer, canExtend, canRetract } = o;
  const end = path[path.length - 1];
  const prev = path.length >= 2 ? path[path.length - 2] : -1;
  const er = Math.floor(end / size);
  const ec = end % size;
  const E = { x: ec * cell + cell / 2, y: er * cell + cell / 2 };
  const dx = pointer.x - E.x;
  const dy = pointer.y - E.y;
  const ax = Math.abs(dx) / cell;
  const ay = Math.abs(dy) / cell;

  const probe = (axis: Axis) => {
    const amt = axis === 'h' ? ax : ay;
    const sgn = axis === 'h' ? Math.sign(dx) : Math.sign(dy);
    if (amt === 0 || sgn === 0) return null;
    const r = axis === 'v' ? er + sgn : er;
    const c = axis === 'h' ? ec + sgn : ec;
    const inside = r >= 0 && c >= 0 && r < size && c < size;
    const n = inside ? r * size + c : -1;
    let mode: RubberResult['mode'] = 'none';
    if (n >= 0 && n === prev) mode = canRetract ? 'retract' : 'none';
    else if (n >= 0 && canExtend(n)) mode = 'extend';
    const dist = mode === 'none' ? Math.min(amt * BLOCKED_GIVE, BLOCKED_GIVE_MAX) : Math.min(amt, RUBBER_REACH);
    const off = sgn * dist * cell;
    const head = axis === 'h' ? { x: E.x + off, y: E.y } : { x: E.x, y: E.y + off };
    return { mode, head, amt };
  };

  // Primary axis: the one the finger favours, sticky to last frame's choice.
  let primary: Axis = ax >= ay ? 'h' : 'v';
  if (o.axis && o.axis !== primary) {
    const cur = o.axis === 'h' ? ax : ay;
    const other = o.axis === 'h' ? ay : ax;
    if (other - cur < AXIS_STICK) primary = o.axis;
  }
  const secondary: Axis = primary === 'h' ? 'v' : 'h';
  const a = probe(primary);
  if (a && a.mode !== 'none') return { mode: a.mode, head: a.head, axis: primary };
  const b = probe(secondary);
  // Fall back to the other axis only if it's legal and the finger has really gone that way.
  if (b && b.mode !== 'none' && b.amt > 0.12) return { mode: b.mode, head: b.head, axis: secondary };
  if (a) return { mode: 'none', head: a.head, axis: primary };
  return { mode: 'none', head: E, axis: o.axis };
}
