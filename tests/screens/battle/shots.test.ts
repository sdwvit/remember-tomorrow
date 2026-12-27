import { describe, expect, it } from "vitest";
import { beamPieces, drawShots, dyingShips, explosionSet, flashShape, impulseShape, smokePoints } from "../../../src/screens/battle/shots";

describe("native shot shapes", () => {
  it("a beam is three ribbon pieces whose split moves to the target as it ages", () => {
    const fresh = beamPieces(5, 5);
    expect(fresh).toHaveLength(3);
    expect(fresh[0]).toEqual([0, 0, 0, 0.9, 1, 1]); // no tail yet
    expect(fresh[2][0]).toBeCloseTo(0.2);
    expect(fresh[2].slice(2)).toEqual([0.9, 0, expect.closeTo(0.9), 0.5]); // the head fades out and narrows to half
    const old = beamPieces(5, 1);
    expect(old[0][1]).toBeCloseTo(0.8);
    expect(old[1][1]).toBe(1);
    expect(beamPieces(1, 1)).toEqual([[0, 1, 1, 1, 1, 0.5]]);
  });
  it("an impulse shot grows from its zero-age size to its full size, the glow around the core", () => {
    const look = { name: "X", forClass: 1, kind: "IMPULSE" as const, zeroAgeSize: 2, maxAgeSize: 6, maxAgeTime: 8, glowSizeMult: 0.5, ellipseRad: 0.5 };
    const span = (pts: [number, number][], i: 0 | 1) => Math.max(...pts.map((p) => Math.abs(p[i])));
    expect(span(impulseShape(look, 0).core, 1)).toBeCloseTo(2);
    expect(span(impulseShape(look, 4).core, 1)).toBeCloseTo(4);
    expect(span(impulseShape(look, 99).core, 1)).toBeCloseTo(6);
    const { core, glow } = impulseShape(look, 8);
    expect(span(core, 0)).toBeCloseTo(3); // across: ellipseRad * size
    expect(span(glow, 0)).toBeGreaterThan(span(core, 0));
    expect(span(glow, 1)).toBeGreaterThan(span(core, 1));
  });
  it("keeps visible smoke at its original age when the rocket and first puff leave the screen", () => {
    const alphas: number[] = [];
    const ctx = {
      globalAlpha: 1,
      setTransform() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      closePath() {},
      fill() { alphas.push(this.globalAlpha); },
    };
    const pr = {
      at: ({ x, y }: { x: number; y: number }) => ({ sx: x, sy: y }),
      onScreen: (x: number) => x >= 0,
      nz: 1,
      dpr: 2,
    };
    const trail = Array.from({ length: 12 }, (_, x) => ({ x, y: 0 }));
    drawShots(ctx as unknown as CanvasRenderingContext2D, pr, [
      { id: 1, side: "player", kind: "rocket", pos: { x: -1, y: 0 }, facing: 0, to: null, trail },
    ]);
    expect(alphas).toEqual(Array.from({ length: 9 }, (_, i) => 0.8 - (0.7 * (i + 1)) / 10));
  });

  it("rocket smoke steps back along the trail a native frame at a time, at most 10 puffs", () => {
    expect(smokePoints({ x: 0, y: 0 })).toEqual([{ x: 0, y: 0 }]);
    // a tick is one native frame (NATIVE_FRAMES_PER_TICK): one puff per trail point
    expect(smokePoints({ x: 0, y: 0 }, [{ x: 4, y: 0 }])).toEqual([0, 4].map((x) => ({ x, y: 0 })));
    const trail = Array.from({ length: 12 }, (_, i) => ({ x: i + 1, y: 0 }));
    expect(smokePoints({ x: 0, y: 0 }, trail)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((x) => ({ x, y: 0 })));
  });
  it("an explosion takes the first sheet whose size bound is above its on-screen size", () => {
    const m = { effects: { "1": ["S", "M", "L"] }, sizeBounds: { "1": [10, 40] }, sizeAbove: { "1": 2 } };
    expect(explosionSet(m, 1, 5)).toBe("S");
    expect(explosionSet(m, 1, 20)).toBe("M");
    expect(explosionSet(m, 1, 400)).toBe("L");
    expect(explosionSet(m, 7, 5)).toBeNull();
  });
  it("a dying ship stays drawn under its explosion until 4 frames before the end", () => {
    const boom = (shipId: number, age: number) => ({ id: shipId, kind: 4 as const, pos: { x: 0, y: 0 }, age, half: 10, shipId });
    expect([...dyingShips([boom(1, 1), boom(2, 20), boom(3, 21), { ...boom(4, 1), kind: 2 as const }])]).toEqual([1, 2]);
  });
  it("a shield flash is a cap out from the hit point, its fan centre near the far rim", () => {
    const { cx, cy, ring } = flashShape(20, 10);
    expect(ring).toHaveLength(32);
    expect([cx, cy]).toEqual([0, -7.5]);
    const ys = ring.map(([, y]) => y);
    expect(Math.min(...ys)).toBeCloseTo(-10); // the far rim, away from the ship
    expect(Math.max(...ys)).toBeCloseTo(0); // nothing reaches past the hit point toward the ship
    expect(ring[8][1]).toBeCloseTo(-2.5); // the near side bows out by a quarter of ry
  });
});
