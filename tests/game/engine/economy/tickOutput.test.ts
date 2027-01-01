import { near } from "../../../../src/game/engine/economy/approx";
import { describe, expect, it } from "vitest";
import {
  ftol,
  EconPlanet,
  tickPlanetOutput,
  itemIncome,
  planetRate,
  type CostNode,
  type TickOutTables,
} from "../../../../src/game/engine/economy/tickOutput";

// Same inputs as tests/fn/tick/tick_output_probe.c (first block); expected values are the native probe's output
// (gcc -m32 build of modules/economy/tick_output.c, printed with %.9g).
const costs = (): CostNode[] => [
  { kind: 5, amt: 100 },
  { kind: -1, amt: 2.5 },
  { kind: 2, amt: 4 },
  { kind: 6, amt: 3 },
  { kind: 8, amt: 2 },
  { kind: 13, amt: 1 },
];
const mk = (emp: number, f48: number) =>
  new EconPlanet({
    empire: emp,
    floats: {
      0x5c: 1000.7,
      0x50: 10,
      0xac: 1.5,
      0xb0: 2,
      0xb4: 3,
      0x48: f48,
      0x54: 1,
    },
    items: [{ type: 3, costs: costs() }],
  });
const tables = (): TickOutTables => {
  const loVal = new Float64Array(0x6c * 2);
  loVal[3] = 50;
  const prov = Array.from({ length: 9 }, () => ({ total: 0 }));
  prov[1].total = 7;
  prov[2].total = 1;
  return {
    loIdx: new Int32Array(48),
    loVal,
    hiIdx: new Int32Array(48),
    hiVal: new Float64Array(0x6c * 2),
    prodB: new Float64Array(100),
    prov,
    scale: 2,
  };
};

describe("tickPlanetOutput vs the native probe", () => {
  const t = tables();
  const p0 = mk(1, 400);
  const p1 = mk(2, 2000);
  p1.setI(0x98, 100);
  tickPlanetOutput(t, [p0, p1], 1);

  it("p0 (local empire)", () => {
    expect(p0.getF(0x60)).toBe(5);
    expect(near(p0.getF(0x50), 12.0035)).toBe(true);
    expect(near(p0.getF(0x5c), 1005.70349)).toBe(true);
    expect(p0.getF(0x48)).toBe(0);
    expect(p0.getI(0x64)).toBe(500);
    expect(p0.getF(0x54)).toBe(4);
    expect([p0.getF(0x34 + 8), p0.getF(0x34 + 24), p0.getF(0x34 + 52)]).toEqual(
      [4, 3, 1],
    );
  });
  it("p1 (other empire: sum5 from i98 * scale + 500)", () => {
    expect(p1.getF(0x60)).toBe(5);
    expect(near(p1.getF(0x50), 12.0035)).toBe(true);
    expect(near(p1.getF(0x5c), 1005.70349)).toBe(true);
    expect(p1.getF(0x48)).toBe(1100);
    expect(p1.getI(0x64)).toBe(0);
    expect(p1.getF(0x54)).toBe(4);
    expect([p1.getF(0x34 + 8), p1.getF(0x34 + 24), p1.getF(0x34 + 52)]).toEqual(
      [4, 3, 1],
    );
  });
  it("provision totals and output per kind", () => {
    expect([t.prov[1].total, t.prov[2].total]).toEqual([12, 6]);
    expect([
      t.prodB[1 * 9 + 2],
      t.prodB[2 * 9 + 2],
      t.prodB[1 * 9 + 5],
    ]).toEqual([4, 4, 100]);
  });
});

describe("ftol", () => {
  it("truncates toward zero", () =>
    expect([ftol(2.9), ftol(-2.9)]).toEqual([2, -2]));
  it("out of range and NaN give 0x80000000", () =>
    expect([ftol(3e9), ftol(-3e9), ftol(NaN)]).toEqual([
      -2147483648, -2147483648, -2147483648,
    ]));
});

describe("planetRate", () => {
  it("is the items' income less the provisions the population eats (ftol of +0x5c)", () => {
    const t = tables();
    const p = mk(1, 400);
    expect(itemIncome(t, p)).toEqual([0, 0, 4, 0, 0, 100]);
    expect(planetRate(t, p)).toEqual([0, 0, 4, 0, 0, 100 - 1000]);
  });
});

it("integration reduces factory work and materials while preserving food and research", () => {
  const planet = mk(1, 1000);
  planet.integration = { owner: 1, until: 24, autonomy: false };
  const t = tables();
  expect(itemIncome(t, planet)[2]).toBeCloseTo(3.4);
  expect(itemIncome(t, planet)[5]).toBe(100);
  tickPlanetOutput(t, [planet], 1);
  expect(planet.production).toBeCloseTo(1 + 3 * 0.75);
  expect(planet.stock(2)).toBeCloseTo(3.4);
  expect(planet.research).toBe(5);
});

it("doubles relic materials and food before consumption, preserving work and research", () => {
  const planet = mk(1, 1000);
  planet.relic = true;
  const t = tables();
  expect(planetRate(t, planet)).toEqual([0, 0, 8, 0, 0, -800]);
  tickPlanetOutput(t, [planet], 1);
  expect(planet.stock(2)).toBe(8);
  expect(t.prodB[9 + 5]).toBe(200);
  expect(planet.production).toBe(4);
  expect(planet.research).toBe(5);
});
