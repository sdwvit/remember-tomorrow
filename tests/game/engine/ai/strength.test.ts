import { describe, expect, it } from "vitest";
import type { Fleet, ShipDesign, ShipGroup } from "../../../../src/game/engine/ai/model";
import {
  enemyPower,
  fleetStrength,
  groupStrength,
  shipStrength,
  winProbability,
} from "../../../../src/game/engine/ai/strength";

const design = (
  shipClass: number,
  attack: number,
  defence: number,
  health: number,
): ShipDesign => ({
  id: 0,
  invasionModules: 0,
  health,
  shipClass,
  attack,
  defence,
  name: "",
  capacity: 0,
  costs: [0, 0, 0, 0, 0],
  sizeIndex: 0,
});
const group = (
  d: ShipDesign,
  count: number,
  children: ShipGroup[] = [],
): ShipGroup => ({
  kind: 1,
  state: 0,
  target: null,
  design: d,
  count,
  modules: 0,
  loaded: 0,
  children,
});

describe("00499070 shipStrength", () => {
  it("scales by hull class", () => {
    expect(shipStrength(design(2, 10, 4, 1))).toEqual({
      attack: 10,
      defence: 4,
    });
    expect(shipStrength(design(3, 10, 4, 1)).attack).toBeCloseTo(12, 5);
    expect(shipStrength(design(5, 32, 4, 1))).toEqual({
      attack: Math.fround(32 / 3.200000047683716),
      defence: 8,
    });
    expect(shipStrength(null)).toEqual({ attack: 0, defence: 0 });
  });
});

describe("004990d0 / 004991c0", () => {
  it("count * strength / health, children clamped", () => {
    const d = design(2, 10, 4, 5);
    const child = group(d, 9);
    const g = group(d, 10, [child]);
    const r = groupStrength(g);
    expect(child.count).toBe(5);
    expect(r).toEqual({ attack: 20 + 10, defence: 8 + 4 });
    const fleet = { groups: [g, group(d, 5)] } as unknown as Fleet;
    expect(fleetStrength(fleet)).toEqual({ attack: 30 + 10, defence: 12 + 4 });
  });
});

describe("00499520 winProbability", () => {
  it("matches the native trace", () => {
    expect(winProbability(0.115875, 648, 0.01, 34.299999)).toBe(995); // game/Trace line 27148 (the 958 line prints rounded inputs)
  });
  it("edge cases", () => {
    expect(winProbability(0, 5, 1, 1)).toBe(0);
    expect(winProbability(5, -1, 1, 1)).toBe(0);
    expect(winProbability(5, 5, 0, 1)).toBe(999);
    expect(winProbability(1, 1, 1, 1)).toBe(500);
  });
});

describe("00499340 enemyPower", () => {
  it("sums fleets of other races only", () => {
    const d = design(2, 10, 4, 5);
    const mk = (owner: number, n: number) =>
      ({ owner, groups: [group(d, n)] }) as unknown as Fleet;
    const star = { fleets: [mk(1, 5), mk(2, 10), mk(3, 5)] } as never;
    expect(enemyPower(star, 1)).toEqual({ attack: 30, defence: 12 });
    expect(enemyPower(null, 1)).toEqual({ attack: 0, defence: 0 });
  });
});
