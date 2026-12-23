import { describe, expect, it } from "vitest";
import { fieldScaleOf, nativeFieldWidth, radiusOf } from "../../../../src/game/engine/battle/sim";

describe("ship radius by body type number", () => {
  it("orders fighter < interceptor < heavy fighter < shuttle < corvette < light < heavy cruiser < battlecruiser < dreadnought", () => {
    const radii = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((t) => radiusOf(t, 0.1875));
    expect([...radii].sort((a, b) => a - b)).toEqual(radii);
    expect(new Set(radii).size).toBe(radii.length);
  });
  it("puts the combat satellite at corvette size and the orbital platform at dreadnought size (00464470)", () => {
    expect(radiusOf(9, 0.1875)).toBe(radiusOf(4, 0.1875));
    expect(radiusOf(10, 0.1875)).toBe(radiusOf(8, 0.1875));
  });
});

describe("native field size (0045d970)", () => {
  const blaster = { range: 900, range2: 0 };
  it("is 4096 wide at least: a small fight is shown at 768 / 4096", () => {
    expect(nativeFieldWidth([{ typeNo: 0, mounts: [blaster] }])).toBe(0x1000);
    expect(fieldScaleOf([{ typeNo: 0, mounts: [blaster] }])).toBe(768 / 4096);
  });
  it("is 8192 wide with more than two big ships", () => {
    const cruiser = { typeNo: 5, mounts: [blaster] };
    expect(nativeFieldWidth([cruiser, cruiser])).toBe(0x1000);
    expect(nativeFieldWidth([cruiser, cruiser, cruiser])).toBe(0x2000);
  });
  it("grows with the ship widths, in 4096 steps", () => {
    // 10 dreadnoughts: 10 * 1760 * 5/2 = 44000 -> (44000 >> 10) / 3 = 14 -> 57344, over 0x9000 so 0xc000
    expect(nativeFieldWidth(Array.from({ length: 10 }, () => ({ typeNo: 8, mounts: [] })))).toBe(0xc000);
    // 5 dreadnoughts: 22000 -> 21 / 3 = 7 -> 28672
    expect(nativeFieldWidth(Array.from({ length: 5 }, () => ({ typeNo: 8, mounts: [] })))).toBe(7 * 0x1000);
  });
  it("is at least 4x the longest weapon reach", () => {
    // reach 1400 + 2200 = 3600 -> 14400 -> 14 / 3 = 4 -> 16384
    expect(nativeFieldWidth([{ typeNo: 0, mounts: [{ range: 1400, range2: 2200 }] }])).toBe(4 * 0x1000);
  });
  it("scales a ship's radius with the field", () => {
    expect(radiusOf(5, 768 / 4096)).toBe(75);
  });
});
