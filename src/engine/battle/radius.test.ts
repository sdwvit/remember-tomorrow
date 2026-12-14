import { describe, expect, it } from "vitest";
import { radiusOf } from "./sim";

describe("ship radius by body type number", () => {
  it("orders fighter < interceptor < heavy fighter < shuttle < corvette < light < heavy cruiser < battlecruiser < dreadnought", () => {
    const radii = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(radiusOf);
    expect([...radii].sort((a, b) => a - b)).toEqual(radii);
    expect(new Set(radii).size).toBe(radii.length);
  });
  it("puts the combat satellite at corvette size and the orbital platform at dreadnought size (00464470)", () => {
    expect(radiusOf(9)).toBe(radiusOf(4));
    expect(radiusOf(10)).toBe(radiusOf(8));
  });
});
