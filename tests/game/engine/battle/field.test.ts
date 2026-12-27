import { describe, expect, it } from "vitest";
import { createFieldGrid, createRangeGrid } from "../../../../src/game/engine/battle/field";
import { delta, wrapDist, wrapPos } from "../../../../src/game/engine/battle/ship";
import type { Vec2 } from "../../../../src/game/engine/battle/types";

/** The list scans the grid replaces: first nearest in list order, any within range; distances the short way round the wrapping field. */
const scanNearest = (pts: Vec2[], ok: (i: number) => boolean, p: Vec2): number | null => {
  let best: number | null = null;
  let bestDist = Infinity;
  pts.forEach((q, i) => {
    const d = wrapDist(p, q);
    if (ok(i) && d < bestDist) {
      best = i;
      bestDist = d;
    }
  });
  return best;
};
const scanWithin = (pts: Vec2[], ok: (i: number) => boolean, p: Vec2, range: number): boolean =>
  pts.some((q, i) => ok(i) && wrapDist(q, p) <= range);

describe("wrapping field", () => {
  it("wraps positions and measures the short way round", () => {
    expect(wrapPos({ x: -1, y: 580 })).toEqual({ x: 767, y: 4 });
    expect(delta({ x: 760, y: 10 }, { x: 8, y: 570 })).toEqual({ x: 16, y: -16 });
    expect(wrapDist({ x: 0, y: 0 }, { x: 767, y: 575 })).toBeCloseTo(Math.SQRT2);
  });
});

describe("field grid", () => {
  it("includes hulls beside a flight crossing both seams and visits each cell only once", () => {
    const pts = [{ x: 767, y: 575 }, { x: 2, y: 3 }, { x: 400, y: 300 }];
    const grid = createFieldGrid(pts.length, (i) => pts[i]);
    pts.forEach((p, i) => grid.place(i, p));
    const seen: number[] = [];
    grid.along({ x: 761, y: 570 }, { x: 8, y: 7 }, 3, (i) => seen.push(i));
    expect(seen.sort()).toEqual([0, 1]);
    seen.length = 0;
    grid.along(pts[1], { x: -1700, y: -1200 }, 3, (i) => seen.push(i));
    expect(seen.sort()).toEqual([0, 1, 2]);
  });

  it("answers as the list scan, ties, wrapping and positions off the arena included", () => {
    let seed = 1;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let round = 0; round < 40; round++) {
      // coarse coordinates make many equal distances; some points far off the arena or at x = -1 like a ship flying in
      const coarse = round % 2 === 0;
      const point = (): Vec2 => {
        const r = rnd();
        if (r < 0.1) {
          return { x: -1, y: Math.floor(rnd() * 576) };
        }
        if (r < 0.15) {
          return { x: (rnd() - 0.5) * 5000, y: (rnd() - 0.5) * 5000 };
        }
        return coarse
          ? { x: Math.floor(rnd() * 24) * 32, y: Math.floor(rnd() * 18) * 32 }
          : { x: rnd() * 768, y: rnd() * 576 };
      };
      const pts = Array.from({ length: 1 + Math.floor(rnd() * 400) }, point);
      const hidden = new Set(pts.map((_, i) => i).filter(() => rnd() < 0.3));
      const ok = (i: number) => !hidden.has(i);
      const grid = createFieldGrid(pts.length, (i) => pts[i]);
      pts.forEach((q, i) => grid.place(i, q));
      // move some, take some out
      for (let k = 0; k < 50; k++) {
        const i = Math.floor(rnd() * pts.length);
        if (rnd() < 0.2) {
          grid.place(i, null);
          hidden.add(i);
        } else {
          pts[i] = point();
          grid.place(i, pts[i]);
        }
      }
      for (let q = 0; q < 200; q++) {
        const p = point();
        expect(grid.nearest(p, ok)).toBe(scanNearest(pts, ok, p));
        const range = rnd() * 500;
        expect(grid.anyWithin(p, range, ok)).toBe(scanWithin(pts, ok, p, range));
      }
    }
  });
});

describe("range grid", () => {
  it("includes new arrivals across both seams and visits each item once even for a whole-field scan", () => {
    const grid = createRangeGrid<number>({ width: 1000, height: 600 });
    const p = { x: 1, y: 1 };
    grid.add({ x: 500, y: 300 }, 0);
    expect(grid.some(p, 4, () => true)).toBe(false);
    grid.add({ x: 999, y: 599 }, 1);
    expect(grid.some(p, 4, (i) => i === 1)).toBe(true);
    const seen: number[] = [];
    grid.some(p, 2000, (i) => {
      seen.push(i);
      return false;
    });
    expect(seen.sort()).toEqual([0, 1]);
  });
});
