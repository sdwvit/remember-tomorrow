import { describe, expect, it } from "vitest";
import { empireSet, fromMask, intersects, isOnly, othersOf, toMask, unionOf, without } from "../../../../src/game/engine/ai/empireSet";

describe("empire sets", () => {
  it("round-trips the native int masks, including the neutral bit and bit 31", () => {
    for (const mask of [0, 1, 0x200, 0x1ff, 0x201, 0x80000000, 0xffffffff]) {
      expect(toMask(fromMask(mask))).toBe(mask);
    }
    expect([...fromMask(0b1010)].sort()).toEqual([1, 3]);
  });

  it("answers the questions the native masks did with & and |", () => {
    expect(intersects(empireSet(1, 2), empireSet(2, 3))).toBe(true);
    expect(intersects(empireSet(1), empireSet(2))).toBe(false);
    expect(intersects(empireSet(), empireSet(2))).toBe(false);
    expect(isOnly(empireSet(4), 4)).toBe(true);
    expect(isOnly(empireSet(4, 9), 4)).toBe(false);
    expect([...unionOf(empireSet(1), empireSet(2))].sort()).toEqual([1, 2]);
    expect([...without(empireSet(1, 2), 1)]).toEqual([2]);
    expect([...othersOf(empireSet(1, 2, 9), 1)]).toEqual([2]);
  });
});
