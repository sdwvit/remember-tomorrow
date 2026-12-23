import { designCodeOfTraits, designTraits } from "../../../../src/game/engine/ai/designFlags";
import { describe, expect, it } from "vitest";
import {
  designContext,
  designFor,
  designIndex,
  lazyDesignArgs,
  loadedFighterUnits,
  setDesign,
  type DesignContext,
} from "../../../../src/game/engine/ai/designs";
import type { DesignWorld } from "../../../../src/game/engine/ai/bodies";
import type { CreateEnv } from "../../../../src/game/engine/ai/createDesign";
import type { MsvcRng } from "../../../../src/game/engine/rng";
import type { Galaxy } from "../../../../src/game/engine/ai/model";
import { makeShipDesign } from "../../../helpers/ships";

const d = makeShipDesign({ id: 7 });
const gal = () =>
  ({ designs: Array(9 * 0x2a).fill(null) }) as unknown as Galaxy;

describe("race design table", () => {
  it("uses the native linear layout", () => {
    expect(designIndex(0, 3, 0)).toBe(18); // 0x5e13e8 - 0x5e13a0 = 0x48 = 18 entries
    expect(designIndex(0, 4, 0)).toBe(24); // 0x5e1400
    expect(designIndex(0, 5, 0)).toBe(30); // 0x5e1418
    expect(designIndex(2, 0, 1)).toBe(2 * 0x2a + 1);
  });
  it("stored entries are returned without creating", () => {
    const g = gal();
    setDesign(g, 1, 3, 2, d);
    expect(designFor(g, 1, 2, 3)).toBe(d);
  });
  it("a missing entry needs the design context", () => {
    designContext.current = null;
    expect(() => designFor(gal(), 1, 2, 3)).toThrow(/designContext/);
  });
});

describe("00494df0 (type, sub) table", () => {
  const w = {
    bodies: Array.from({ length: 11 }, (_, k) => ({ typeNo: k === 9 ? 0 : k })),
    techFlag: () => true,
  } as DesignWorld;
  let tick = 0;
  const rng = {
    rand: () => (tick = (tick * 7 + 3) % 32768),
  } as unknown as MsvcRng;
  const c = {
    rng,
    world: w,
    env: {} as CreateEnv,
    scienceRace: () => 0,
  } as DesignContext;
  const args = (type: number, sub: number) => lazyDesignArgs(c, 0, sub, type);
  const codeOf = (type: number, sub: number) => {
    const t = args(type, sub)?.traits;
    return t && designCodeOfTraits(t);
  };
  it("fixed-argument entries", () => {
    expect(args(1, 3)).toEqual({
      type: 1,
      traits: designTraits("rocket", "enginesFirst"),
      body: 4,
    });
    expect(args(6, 0)).toEqual({
      type: 6,
      traits: designTraits("rocket", "enginesFirst"),
      body: 4,
    });
    expect(args(7, 0)).toBeNull();
    expect(codeOf(4, 0)).toBe(0xe0);
    expect(codeOf(4, 2)).toBe(0x284);
    expect(codeOf(4, 3)).toBe(0x2e4);
    expect(codeOf(4, 4)).toBe(0x81);
    expect(codeOf(4, 5)).toBe(0x82);
    expect([0, 1, 2, 3, 4, 5, 6].map((s) => codeOf(5, s))).toEqual([
      0x8c, 0xec, 0x28c, 0x28c, 1, 0x8a, 0x88,
    ]);
    expect([0, 1, 2, 3, 4, 5, 6].map((s) => codeOf(0, s))).toEqual([
      10, 0x3a, 0x214, 0x22c, 1, 2, 8,
    ]);
  });
});

describe("00498790 loadedFighterUnits", () => {
  it("sums loaded / hangar divisor per group (int division)", () => {
    const hull = makeShipDesign({ sizeIndex: 2 }); // divisor 25
    expect(
      loadedFighterUnits(
        { groups: [{ loaded: 60 }, { loaded: 49 }, { loaded: 24 }] },
        hull,
      ),
    ).toBe(2 + 1 + 0);
    expect(loadedFighterUnits({ groups: [] }, hull)).toBe(0);
  });
});
