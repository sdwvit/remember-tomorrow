import { describe, expect, it } from "vitest";
import type { Galaxy, PlanetMods, Star } from "../../../../src/game/engine/ai/model";
import {
  planetBaseValue,
  queuedItemScore,
  refreshSlotValues,
} from "../../../../src/game/engine/ai/starvalue";

const star = (n: number) =>
  ({
    slots: Array.from({ length: n }, () => ({
      owner: 9,
      quality: 2,
      value: -1,
    })),
  }) as unknown as Star;
const planet = (
  s: Star,
  queue: number[],
  pop = 1,
  prod = 1,
  sci = 1,
): PlanetMods => ({ star: s, popMod: pop, prodMod: prod, sciMod: sci, queue });

describe("00496860 planetBaseValue", () => {
  it("modifier formula and kind offsets", () => {
    const g = {
      planets: [planet({} as Star, [], 1.2, 1.29, 0.9)],
    } as unknown as Galaxy;
    // trunc(20.000001)/2=10, trunc(29)/2=14, -trunc(-90+100)=-10 (float32 0.9 = 0.89999998)
    const base = planetBaseValue(g, 4, 0);
    expect(base).toBe(10 + 14 - Math.trunc(Math.fround(0.9) * -100 + 100));
    expect(planetBaseValue(g, 0, 0)).toBe(base + 0x14);
    expect(planetBaseValue(g, 2, 0)).toBe(base + 10);
  });
});

describe("004965f0 refreshSlotValues", () => {
  it("scores by item type, k-th planet of the star, once per tick", () => {
    expect([0, 4, 5, 6, 7, 8, 9, 1, 3, 10, 70].map(queuedItemScore)).toEqual([
      5, 5, 1, 10, 3, 3, 15, 2, 2, 1, 1,
    ]);
    const a = star(2),
      b = star(1);
    const g = {
      stars: [a, b],
      valueTick: -1,
      planets: [planet(b, [9]), planet(a, [0, 6]), planet(a, [])],
    } as unknown as Galaxy;
    refreshSlotValues(g, 10);
    expect([a.slots[0].value, a.slots[1].value, b.slots[0].value]).toEqual([
      15, 0, 15,
    ]);
    a.slots[0].value = 99;
    refreshSlotValues(g, 10);
    expect(a.slots[0].value).toBe(99);
    refreshSlotValues(g, 11);
    expect(a.slots[0].value).toBe(15);
  });
});
