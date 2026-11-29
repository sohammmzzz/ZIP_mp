import { describe, expect, it } from 'vitest';
import { buildD, rubberHead, RUBBER_REACH, type Pt } from '@/games/path/components/thread';

const CELL = 100;
const size = 6;
const centre = (i: number): Pt => ({ x: (i % size) * CELL + CELL / 2, y: Math.floor(i / size) * CELL + CELL / 2 });
const all = () => true;

describe('rubberHead (thread head follows the finger)', () => {
  it('extends along the legal axis to the finger projection', () => {
    const path = [0];
    const r = rubberHead({ size, cell: CELL, path, pointer: { x: 50 + 37, y: 50 + 9 }, axis: null, canExtend: all, canRetract: true });
    expect(r.mode).toBe('extend');
    expect(r.axis).toBe('h');
    expect(r.head).toEqual({ x: 87, y: 50 }); // perpendicular drift is ignored
  });

  it('is continuous across a step: same head just before and just after committing the next cell', () => {
    const finger = { x: 50 + 58, y: 52 }; // 0.58 cell past cell 0's centre (the step threshold)
    const before = rubberHead({ size, cell: CELL, path: [0], pointer: finger, axis: null, canExtend: all, canRetract: true });
    const after = rubberHead({ size, cell: CELL, path: [0, 1], pointer: finger, axis: before.axis, canExtend: all, canRetract: true });
    expect(before.mode).toBe('extend');
    expect(after.mode).toBe('retract'); // the finger is still a little behind the new end
    expect(after.head.x).toBeCloseTo(before.head.x, 6);
    expect(after.head.y).toBeCloseTo(before.head.y, 6);
  });

  it('caps the reach so the head never runs ahead into an uncommitted cell', () => {
    const r = rubberHead({ size, cell: CELL, path: [0], pointer: { x: 400, y: 50 }, axis: null, canExtend: all, canRetract: true });
    expect(r.head.x).toBeCloseTo(50 + RUBBER_REACH * CELL);
  });

  it('only gives a tiny tug toward a blocked cell (wall / visited / out of order)', () => {
    const r = rubberHead({ size, cell: CELL, path: [0], pointer: { x: 140, y: 50 }, axis: null, canExtend: () => false, canRetract: true });
    expect(r.mode).toBe('none');
    expect(r.head.x - 50).toBeLessThanOrEqual(6.0001);
  });

  it('never pokes outside the grid', () => {
    const r = rubberHead({ size, cell: CELL, path: [0], pointer: { x: -60, y: 50 }, axis: null, canExtend: all, canRetract: true });
    expect(r.mode).toBe('none');
    expect(r.head.x).toBeGreaterThanOrEqual(50 - 6.0001);
  });

  it('falls back to the other axis when the favoured one is blocked', () => {
    // cell 0 → right is blocked, down (cell 6) is legal
    const r = rubberHead({
      size,
      cell: CELL,
      path: [0],
      pointer: { x: 50 + 40, y: 50 + 30 },
      axis: null,
      canExtend: (c) => c === 6,
      canRetract: true,
    });
    expect(r.mode).toBe('extend');
    expect(r.axis).toBe('v');
    expect(r.head).toEqual({ x: 50, y: 80 });
  });

  it('sticks to its axis near the diagonal (no flicker)', () => {
    // vertical wins by only 0.03 cell, below the stickiness margin
    const r = rubberHead({ size, cell: CELL, path: [7], pointer: { x: centre(7).x + 30, y: centre(7).y + 33 }, axis: 'h', canExtend: all, canRetract: true });
    expect(r.axis).toBe('h');
  });

  it('does not retract when retracting is not allowed', () => {
    const r = rubberHead({ size, cell: CELL, path: [0, 1], pointer: { x: 120, y: 50 }, axis: null, canExtend: all, canRetract: false });
    expect(r.mode).toBe('none');
  });

  it('per-frame cost is negligible for a full 7×7 path (bench)', () => {
    const s = 7;
    const path = Array.from({ length: 49 }, (_, i) => i);
    const pts = path.map((i) => ({ x: (i % s) * CELL + 50, y: Math.floor(i / s) * CELL + 50 }));
    const N = 20000;
    const t0 = performance.now();
    let acc = 0;
    for (let i = 0; i < N; i++) {
      const r = rubberHead({ size: s, cell: CELL, path, pointer: { x: 650 - (i % 40), y: 650 }, axis: 'h', canExtend: (c) => !path.includes(c), canRetract: true });
      acc += buildD([pts[47], r.head]).length; // the per-frame tail string
    }
    const perFrameUs = ((performance.now() - t0) / N) * 1000;
    expect(acc).toBeGreaterThan(0);
    // Generous bound so CI never flakes; locally this is ~1µs.
    expect(perFrameUs).toBeLessThan(200);
  });
});
