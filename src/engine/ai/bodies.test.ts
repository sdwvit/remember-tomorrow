import { describe, expect, it } from "vitest";
import type { MsvcRng } from "../rng";
import {
  highestLargeBody,
  highestSmallBody,
  isBodyAvailable,
  randomBodyOf3,
  selectLargeBody,
  TECH_GLOBAL,
  type DesignWorld,
} from "./bodies";

const world = (typeNos: (number | null)[], open: number[] = []): DesignWorld => ({
  bodies: typeNos.map((t) => (t === null ? null : { typeNo: t })),
  techFlag: (g) => open.includes(g),
});

describe("body availability and selectors", () => {
  it("00404570 per type number", () => {
    const w = world([], [TECH_GLOBAL.INTERCEPTOR]);
    expect(isBodyAvailable(w, 0, { typeNo: 1 })).toBe(true);
    expect(isBodyAvailable(w, 0, { typeNo: 2 })).toBe(false);
    expect(isBodyAvailable(w, 0, { typeNo: 4 })).toBe(true);
    expect(() => isBodyAvailable(w, 0, { typeNo: 11 })).toThrow(/Wrong typeNo/);
  });
  it("random selectors consume rand() in native order", () => {
    const seq = (...v: number[]) => ({ rand: () => v.shift() as number }) as unknown as MsvcRng;
    const w = world(
      [null, 1, 2, 4, null, 6, 7, 8, null, null, null],
      [TECH_GLOBAL.INTERCEPTOR, TECH_GLOBAL.LINEARCRUISER, TECH_GLOBAL.DREDNOUGHT],
    );
    // 00494b00: rand 0 -> slot 0 (no body), rand 32767 -> slot 2 (type 2 closed), rand 16384 -> slot 1 (type 1 open)
    expect(randomBodyOf3(w, seq(0, 32767, 16384), 0)).toBe(1);
    // 00494d40: best large slot 7; draw 5..9 keeps it
    expect(selectLargeBody(w, seq(20000), 0)).toBe(7);
    // draw 0 (<5): next rand 32767 -> step down 2 (slot 5, type 6 closed), then rand 0 -> step 0 (slot 7)
    expect(selectLargeBody(w, seq(0, 32767, 0), 0)).toBe(7);
    // no available large body -> 4 without consuming rand()
    expect(selectLargeBody(world([null, null, null, null, null], []), seq(), 0)).toBe(4);
  });
  it("00494b90 / 00494c60 scan from the top", () => {
    const w = world(
      [1, 2, 4, null, null, 6, 7, 8, null, null, null],
      [TECH_GLOBAL.INTERCEPTOR, TECH_GLOBAL.LINEARCRUISER],
    );
    expect(highestSmallBody(w, 0)).toBe(2); // slot 3 empty, slot 2 type 4 has no tech
    expect(highestLargeBody(w, 0)).toBe(6); // slot 7 (type 8) is closed, slot 6 (type 7) is open
  });
});
