import { describe, expect, it } from "vitest";
import { createFieldGrid } from "./field";
import type { Vec2 } from "./types";

/** The list scans the grid replaces: first nearest in list order, any within range. */
const scanNearest = (pts: Vec2[], ok: (i: number) => boolean, p: Vec2): number | null => {
  let best: number | null = null;
  let bestDist = Infinity;
  pts.forEach((q, i) => {
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (ok(i) && d < bestDist) {
      best = i;
      bestDist = d;
    }
  });
  return best;
};
const scanWithin = (pts: Vec2[], ok: (i: number) => boolean, p: Vec2, range: number): boolean =>
  pts.some((q, i) => ok(i) && Math.hypot(q.x - p.x, q.y - p.y) <= range);

describe("field grid", () => {
  it("answers as the list scan, ties and positions off the arena included", () => {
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
        const range = rnd() * 300;
        expect(grid.anyWithin(p, range, ok)).toBe(scanWithin(pts, ok, p, range));
      }
    }
  });
});
